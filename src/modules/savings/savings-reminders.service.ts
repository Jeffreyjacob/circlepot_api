import { Injectable, Logger } from "@nestjs/common";
import { PrismaService } from "../../infra/database/database.service";
import { InstallmentStatus, SavingsStatus } from "../../generated/prisma/enums";
import { MailQueueService } from "../mail/mail.queue.service";
import { ConfigService } from "@nestjs/config";

@Injectable()
export class SavingReminderService {
  private readonly logger = new Logger(SavingReminderService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailQueue: MailQueueService,
    private readonly config: ConfigService
  ) {}

  async dueSoonNotification(now: Date): Promise<number> {
    const until = new Date(now.getTime() + 48 * 60 * 60 * 1000);

    const savingDeposits = await this.prisma.savingsDeposit.findMany({
      where: {
        goal: {
          status: SavingsStatus.ACTIVE,
          user: {
            emailVerifiedAt: { not: null },
          },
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
        goal: {
          select: {
            id: true,
            name: true,
            user: {
              select: {
                id: true,
                email: true,
                name: true,
              },
            },
          },
        },
      },
    });

    for (const sd of savingDeposits) {
      const claimed = await this.prisma.savingsDeposit.updateMany({
        where: {
          id: sd.id,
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
          template: "saving-deposit-dueSoon",
          name: sd.goal.user.name,
          to: sd.goal.user.email,
          dueAt: sd.dueAt.toISOString(),
          goal: sd.goal.name,
          amountKobo: sd.amountKobo,
          url: `${this.config.getOrThrow<string>("FRONTEND_URL")}/app/savings/${sd.goal.id}`,
        });
      } catch (error: any) {
        await this.prisma.savingsDeposit.update({
          where: {
            id: sd.id,
          },
          data: {
            dueSoonReminderSentAt: null,
          },
        });
        const reason = error instanceof Error ? error.message : String(error);
        this.logger.error(reason);
      }
    }
    return savingDeposits.length;
  }

  async overDueNotification(now: Date): Promise<number> {
    const savingDeposits = await this.prisma.savingsDeposit.findMany({
      where: {
        goal: {
          status: SavingsStatus.ACTIVE,
          user: {
            emailVerifiedAt: { not: null },
          },
        },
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
        goal: {
          select: {
            id: true,
            name: true,
            user: {
              select: {
                id: true,
                email: true,
                name: true,
              },
            },
          },
        },
      },
    });

    for (const sd of savingDeposits) {
      const claimed = await this.prisma.savingsDeposit.updateMany({
        where: {
          id: sd.id,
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
          template: "saving-deposit-overdue",
          to: sd.goal.user.email,
          name: sd.goal.user.name,
          goal: sd.goal.name,
          amountKobo: sd.amountKobo,
          url: `${this.config.getOrThrow<string>("FRONTEND_URL")}/app/savings/${sd.goal.id}`,
        });
      } catch (error: any) {
        await this.prisma.savingsDeposit.update({
          where: {
            id: sd.id,
          },
          data: {
            overdueNoticeSentAt: null,
          },
        });
        const reason = error instanceof Error ? error.message : String(error);
        this.logger.error(reason);
      }
    }

    return savingDeposits.length;
  }
}
