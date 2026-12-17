import { Injectable, Logger } from "@nestjs/common";
import { PrismaService } from "../../infra/database/database.service";
import {
  CycleStatus,
  GroupStatus,
  InstallmentStatus,
  LedgerType,
  MemberStatus,
  PaymentStatus,
  PayoutStatus,
  PayoutType,
  SavingsStatus,
  WebhookStatus,
} from "../../generated/prisma/enums";
import { LATE_AFTER_HOURS } from "./cycles.constants";
import { Prisma } from "../../generated/prisma/client";
import { InjectQueue } from "@nestjs/bullmq";
import { WEBHOOK_QUEUE } from "../webhooks/webhooks.constants";
import { Queue } from "bullmq";
import { PayoutsService } from "../payouts/payout.service";
import { MailQueueService } from "../mail/mail.queue.service";
import { ConfigService } from "@nestjs/config";
import { SavingReminderService } from "../savings/savings-reminders.service";

const HOUR_MS = 60 * 60 * 1000;
const MINUTES_MS = 60 * 1000;

@Injectable()
export class CycleEngineService {
  private readonly logger = new Logger(CycleEngineService.name);

  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue(WEBHOOK_QUEUE) private readonly webhookQueue: Queue,
    private readonly payouts: PayoutsService,
    private readonly mailQueue: MailQueueService,
    private readonly config: ConfigService,
    private readonly savingReminder: SavingReminderService
  ) {}

  async tick(now: Date = new Date()) {
    const started = await this.safely("startDueCycle", () =>
      this.startDueCycles(now)
    );
    const overdue = await this.safely("markOverdue", () =>
      this.markOverdue(now)
    );
    const funded = await this.safely("fundCycles", () => this.fundCycles(now));
    const retried = await this.safely("retryFailedPayouts", () =>
      this.payouts.retryFailed(now)
    );
    const dispatched = await this.safely("dispatchPayouts", () =>
      this.payouts.dispatchDue(now)
    );
    const installmentDueSoon = await this.safely("installmentDueSoon", () =>
      this.dueSoonNotification(now)
    );
    const installmentOverDue = await this.safely("installmentOverDue", () =>
      this.overDueNotification(now)
    );

    const savingDepositDueSoon = await this.safely("installmentOverDue", () =>
      this.savingReminder.dueSoonNotification(now)
    );

    const savingDepositOverdue = await this.safely("installmentOverDue", () =>
      this.savingReminder.overDueNotification(now)
    );

    if (
      started +
        overdue +
        funded +
        retried +
        dispatched +
        installmentDueSoon +
        savingDepositDueSoon +
        savingDepositOverdue +
        installmentOverDue >
      0
    ) {
      this.logger.log(
        `tick: ${started} started, ${overdue} overdue, ${funded} funded, ${retried} retried, ${dispatched} dispatched, ${installmentOverDue} dueSoonNotifications, ${installmentOverDue} overdueNotifications, ${savingDepositDueSoon} savingDepositDueSoon, ${savingDepositOverdue} savingDepositOverDue`
      );
    }
  }

  private async safely(
    name: string,
    fn: () => Promise<number>
  ): Promise<number> {
    try {
      return await fn();
    } catch (error: any) {
      this.logger.error(
        `${name}:${error instanceof Error ? error.message : String(error)}`
      );
      return 0;
    }
  }

  private async startDueCycles(now: Date): Promise<number> {
    const result = await this.prisma.cycle.updateMany({
      where: {
        status: CycleStatus.UPCOMING,
        startsAt: { lt: now },
        group: { status: GroupStatus.ACTIVE },
      },
      data: {
        status: CycleStatus.COLLECTING,
      },
    });
    return result.count;
  }

  private async markOverdue(now: Date): Promise<number> {
    const cutOff = new Date(now.getTime() - LATE_AFTER_HOURS * HOUR_MS);

    const groups = await this.prisma.group.findMany({
      where: { status: GroupStatus.ACTIVE },
      select: { id: true, lateFreeKobo: true },
    });

    let total = 0;
    for (const group of groups) {
      const result = await this.prisma.installment.updateMany({
        where: {
          status: InstallmentStatus.PENDING,
          dueAt: { lte: cutOff },
          cycle: { groupId: group.id },
        },
        data: {
          status: InstallmentStatus.OVERDUE,
          lateFeeKobo: group.lateFreeKobo,
        },
      });
      total += result.count;
    }

    const savingGoals = await this.prisma.savingsGoal.findMany({
      where: { status: SavingsStatus.ACTIVE },
      select: { id: true },
    });

    for (const goal of savingGoals) {
      const result = await this.prisma.savingsDeposit.updateMany({
        where: {
          status: InstallmentStatus.PENDING,
          dueAt: { lte: cutOff },
          goalId: goal.id,
        },
        data: {
          status: InstallmentStatus.OVERDUE,
        },
      });

      total += result.count;
    }

    return total;
  }

  private async fundCycles(now: Date): Promise<number> {
    const cycles = await this.prisma.cycle.findMany({
      where: {
        status: CycleStatus.COLLECTING,
        group: { status: GroupStatus.ACTIVE },
      },
      orderBy: [{ groupId: "asc" }, { number: "asc" }],
      select: { id: true, endsAt: true },
    });

    let funded = 0;
    for (const { id, endsAt } of cycles) {
      if (endsAt > now) {
        const unpaid = await this.prisma.installment.count({
          where: { cycleId: id, status: { not: InstallmentStatus.PAID } },
        });
        if (unpaid > 0) continue;
      }
      try {
        if ((await this.processCycle(id, now)) === "funded") funded++;
      } catch (error: any) {
        this.logger.error(
          `cycle ${id} failed: ${error instanceof Error ? error.message : String(error)}`
        );
      }
    }
    return funded;
  }

  private async processCycle(
    cycleId: string,
    now: Date
  ): Promise<"funded" | "waiting" | "skipped"> {
    return this.prisma.$transaction(
      async (tx) => {
        const found = await tx.cycle.findUnique({
          where: { id: cycleId },
          select: { groupId: true },
        });

        await tx.$queryRaw`SELECT id FROM "Group" WHERE id = ${found?.groupId} FOR UPDATE`;

        const cycle = await tx.cycle.findFirstOrThrow({
          where: { id: cycleId },
          include: { group: true },
        });

        if (
          cycle.status !== CycleStatus.COLLECTING ||
          cycle.group.status !== GroupStatus.ACTIVE
        ) {
          return "skipped";
        }

        const earlierOpen = await tx.cycle.count({
          where: {
            groupId: cycle.groupId,
            number: { lt: cycle.number },
            status: { in: [CycleStatus.UPCOMING, CycleStatus.COLLECTING] },
          },
        });

        if (earlierOpen > 0) return "waiting";

        if (cycle.endsAt <= now) await this.coverShortFails(tx, cycle, now);
        const unpaid = await tx.installment.count({
          where: { cycleId, status: { not: InstallmentStatus.PAID } },
        });

        if (unpaid > 0) return "waiting";

        const recipient = await tx.membership.findFirst({
          where: {
            groupId: cycle.groupId,
            status: MemberStatus.ACCEPTED,
            payoutOrder: cycle.number,
          },
          select: { id: true, userId: true },
        });

        if (!recipient) {
          this.logger.warn(
            `cycle ${cycleId}: no member hold payout position ${cycle.number}`
          );
          return "waiting";
        }

        const account = await tx.payoutAccount.findFirst({
          where: {
            userId: recipient.userId,
            isDefault: true,
            recipientCode: { not: null },
          },
          select: { id: true },
        });

        if (!account) {
          this.logger.warn(
            `cycle ${cycleId}: the recipient has no default payout`
          );
          return "waiting";
        }

        const payments = await tx.payment.findMany({
          where: { status: PaymentStatus.SUCCESS, installment: { cycleId } },
          select: {
            amountKobo: true,
            installment: { select: { amountKobo: true } },
          },
        });

        const lateFees = payments.reduce(
          (sum, p) =>
            sum +
            Math.max(
              0,
              p.amountKobo - (p.installment?.amountKobo ?? p.amountKobo)
            ),
          0
        );

        const isLast = cycle.number === cycle.group.seats;
        const heldKobo = isLast
          ? 0
          : Math.floor((cycle.group.potKobo * cycle.group.heldPercent) / 100);

        const amountKobo = cycle.group.potKobo - heldKobo + lateFees;

        await tx.payout.create({
          data: {
            type: PayoutType.CYCLE_PAYOUT,
            cycleId,
            membershipId: recipient.id,
            payoutAccountId: account.id,
            amountKobo,
            heldKobo,
            status: PayoutStatus.PENDING,
            reference: `po-${cycleId}`,
          },
        });

        await tx.cycle.update({
          where: { id: cycleId },
          data: { status: CycleStatus.FUNDED, fundedAt: now },
        });

        return "funded";
      },
      {
        timeout: 30_000,
      }
    );
  }

  private async coverShortFails(
    tx: Prisma.TransactionClient,
    cycle: { id: string; groupId: string },
    now: Date
  ) {
    const unpaid = await tx.installment.findMany({
      where: { cycleId: cycle.id, status: { not: InstallmentStatus.PAID } },
      orderBy: [{ membershipId: "asc" }, { sequence: "asc" }],
      select: {
        id: true,
        amountKobo: true,
        membershipId: true,
        membership: { select: { userId: true } },
      },
    });

    const byMember = new Map<
      string,
      { userId: string; items: { id: string; amountKobo: number }[] }
    >();

    for (const i of unpaid) {
      const entry = byMember.get(i.membershipId) ?? {
        userId: i.membership.userId,
        items: [],
      };
      entry.items.push({ id: i.id, amountKobo: i.amountKobo });
      byMember.set(i.membershipId, entry);
    }

    for (const [membershipId, entry] of byMember) {
      const owned = entry.items.reduce((sum, i) => sum + i.amountKobo, 0);
      const held = await this.heldBalance(
        tx,
        cycle.groupId,
        membershipId,
        entry.userId
      );

      if (held < owned) continue;

      for (const item of entry.items) {
        const claimed = await tx.installment.updateMany({
          where: { id: item.id, status: { not: InstallmentStatus.PAID } },
          data: { status: InstallmentStatus.PAID, paidAt: now },
        });

        if (claimed.count !== 1) continue;

        await tx.ledgerEntry.create({
          data: {
            idempotencyKey: `cover:${item.id}`,
            groupId: cycle.groupId,
            userId: entry.userId,
            type: LedgerType.HELD_APPIED,
            amountKobo: item.amountKobo,
          },
        });
        this.logger.warn(`installment ${item.id} covered from held money`);
      }
    }
  }

  private async heldBalance(
    tx: Prisma.TransactionClient,
    groupId: string,
    membershipId: string,
    userId: string
  ): Promise<number> {
    const held = await tx.payout.aggregate({
      _sum: { heldKobo: true },
      where: { membershipId, type: PayoutType.CYCLE_PAYOUT },
    });
    const applied = await tx.ledgerEntry.aggregate({
      _sum: { amountKobo: true },
      where: { groupId, userId, type: LedgerType.HELD_APPIED },
    });

    return (held._sum.heldKobo ?? 0) - (applied._sum.amountKobo ?? 0);
  }

  private async requestStuckWebhooks(now: Date): Promise<number> {
    const stuck = await this.prisma.webhookEvent.findMany({
      where: {
        status: { in: [WebhookStatus.RECIEVED, WebhookStatus.FAILED] },
        recievedAt: { lt: new Date(now.getTime() - 5 * MINUTES_MS) },
        attempts: { lt: 20 },
      },
      orderBy: { recievedAt: "asc" },
      take: 50,
      select: { id: true },
    });

    const bucket = Math.floor(now.getTime() / (10 * MINUTES_MS));
    for (const event of stuck) {
      await this.webhookQueue.add(
        "process",
        {
          webhookEventId: event.id,
        },
        {
          jobId: `${event.id}-sweep-${bucket}`,
          attempts: 8,
          backoff: { type: "exponential", delay: 10_000 },
          removeOnComplete: true,
          removeOnFail: { age: 7 * 24 * 3600 },
        }
      );
    }
    return stuck.length;
  }

  private async dueSoonNotification(now: Date) {
    const until = new Date(now.getTime() + 48 * 60 * 60 * 1000);

    const installments = await this.prisma.installment.findMany({
      where: {
        membership: {
          status: MemberStatus.ACCEPTED,
          user: { emailVerifiedAt: { not: null } },
        },
        status: InstallmentStatus.PENDING,
        paidAt: null,
        dueAt: {
          gt: now,
          lte: until,
        },
        dueSoonReminderSentAt: null,
      },
      orderBy: { dueAt: "asc" },
      take: 10,
      select: {
        id: true,
        dueAt: true,
        amountKobo: true,
        membership: {
          select: {
            user: {
              select: {
                name: true,
                email: true,
              },
            },
          },
        },
        cycle: {
          select: {
            group: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        },
      },
    });

    for (const inst of installments) {
      const claimed = await this.prisma.installment.updateMany({
        where: {
          id: inst.id,
          status: InstallmentStatus.PENDING,
          paidAt: null,
          dueSoonReminderSentAt: null,
        },
        data: {
          dueSoonReminderSentAt: new Date(),
        },
      });

      if (claimed.count === 0) {
        this.logger.log("email already sent");
        continue;
      }

      try {
        await this.mailQueue.enqueue({
          template: "installment-dueSoon",
          name: inst.membership.user.name,
          to: inst.membership.user.email,
          group: inst.cycle.group.name,
          dueAt: inst.dueAt.toISOString(),
          amountKobo: inst.amountKobo,
          url: `${this.config.getOrThrow<string>("FRONTEND_URL")}/app/circles/${inst.cycle.group.id}`,
        });
      } catch (error: any) {
        await this.prisma.installment.update({
          where: {
            id: inst.id,
          },
          data: {
            dueSoonReminderSentAt: null,
          },
        });
        const reason = error instanceof Error ? error.message : String(error);
        this.logger.error(reason);
      }
    }

    return installments.length;
  }

  private async overDueNotification(now: Date) {
    const installments = await this.prisma.installment.findMany({
      where: {
        membership: {
          status: MemberStatus.ACCEPTED,
          user: { emailVerifiedAt: { not: null } },
        },
        cycle: { group: { status: GroupStatus.ACTIVE } },
        status: InstallmentStatus.OVERDUE,
        paidAt: null,
        overdueNoticeSentAt: null,
      },
      orderBy: { dueAt: "asc" },
      take: 50,
      select: {
        id: true,
        dueAt: true,
        amountKobo: true,
        lateFeeKobo: true,
        membership: {
          select: {
            user: {
              select: {
                name: true,
                email: true,
              },
            },
          },
        },
        cycle: {
          select: {
            group: {
              select: {
                id: true,
                name: true,
              },
            },
          },
        },
      },
    });

    for (const inst of installments) {
      const claimed = await this.prisma.installment.updateMany({
        where: {
          id: inst.id,
          status: InstallmentStatus.OVERDUE,
          paidAt: null,
          overdueNoticeSentAt: null,
        },
        data: {
          overdueNoticeSentAt: new Date(),
        },
      });

      if (claimed.count === 0) {
        this.logger.log("email already sent");
        continue;
      }

      try {
        await this.mailQueue.enqueue({
          template: "installment-overdue",
          to: inst.membership.user.email,
          name: inst.membership.user.name,
          group: inst.cycle.group.name,
          amountKobo: inst.amountKobo,
          lateFeeKobo: inst.lateFeeKobo,
          url: `${this.config.getOrThrow<string>("FRONTEND_URL")}/app/circles/${inst.cycle.group.id}`,
        });
      } catch (error: any) {
        await this.prisma.installment.update({
          where: {
            id: inst.id,
          },
          data: {
            overdueNoticeSentAt: null,
          },
        });
        const reason = error instanceof Error ? error.message : String(error);
        this.logger.error(reason);
      }
    }

    return installments.length;
  }
}
