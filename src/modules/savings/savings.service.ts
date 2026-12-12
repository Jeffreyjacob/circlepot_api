import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "../../infra/database/database.service";
import { CreateSavingGoalDto } from "./dto/create-goal.dto";
import { buildSchedule, ScheduleError } from "../groups/domain/schedule";
import {
  InstallmentStatus,
  SavingsStatus,
  UnlockRule,
} from "../../generated/prisma/enums";
import { formatNaira } from "../../common/utils/money";
import { SavingListDto } from "./dto/list-goals.dto";
import { Prisma } from "../../generated/prisma/client";

const MIN_DEPOSIT_KOBO = 50_000;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MAX_DURATION_DAYS = 5 * 356;

@Injectable()
export class SavingService {
  constructor(private readonly prisma: PrismaService) {}

  private progressPercent(paidKobo: number, targetKobo: number) {
    return targetKobo > 0
      ? Math.min(100, Math.floor((paidKobo * 100) / targetKobo))
      : 0;
  }

  async createSavingGoal(userId: string, data: CreateSavingGoalDto) {
    if (data.unlockRule !== UnlockRule.AT_TARGET) {
      throw new BadRequestException(
        "Only withdraw at target goals are supported for now"
      );
    }

    const startDate = new Date(data.startDate);
    const endDate = new Date(data.endDate);

    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
      throw new BadRequestException("start and end dates must be valid dates");
    }

    const now = new Date();
    const todayUtc = new Date(
      Date.UTC(now.getFullYear(), now.getUTCMonth(), now.getUTCDate())
    );

    if (startDate.getTime() < todayUtc.getTime()) {
      throw new BadRequestException("start date can't be the past");
    }

    const durationDays = Math.floor(
      (endDate.getTime() - startDate.getTime()) / MS_PER_DAY
    );

    if (durationDays > MAX_DURATION_DAYS) {
      throw new BadRequestException("a goal can last at most 5 years");
    }

    if (startDate.getTime() >= endDate.getTime()) {
      throw new BadRequestException(
        "start date must not be greater than end date"
      );
    }

    const user = await this.prisma.user.findUnique({
      where: {
        id: userId,
      },
    });

    if (!user) throw new NotFoundException("unable to find user");

    const payoutAccount = await this.prisma.payoutAccount.findFirst({
      where: {
        userId,
        isDefault: true,
        recipientCode: { not: null },
      },
      select: {
        id: true,
      },
    });

    if (!payoutAccount)
      throw new BadRequestException(
        "you have not default payout account, Please add one"
      );

    let schedule;

    try {
      schedule = buildSchedule({
        potKobo: data.targetKobo,
        seats: 1,
        frequency: data.frequency,
        startDate,
        endDate,
      });
    } catch (error: any) {
      if (error instanceof ScheduleError)
        throw new BadRequestException(error.message);
      throw error;
    }

    const deposits = schedule.cycles[0].installments;
    const smallest = Math.min(...deposits.map((d) => d.amountKobo));

    if (smallest < MIN_DEPOSIT_KOBO) {
      const minTargetKobo = MIN_DEPOSIT_KOBO * deposits.length;
      throw new BadRequestException(
        `Each deposit must be at least ${formatNaira(MIN_DEPOSIT_KOBO)}.` +
          `For this schedule (${deposits.length} deposits) your target must be at least ${formatNaira(minTargetKobo)}`
      );
    }

    return await this.prisma.savingsGoal.create({
      data: {
        userId,
        name: data.name,
        targetKobo: data.targetKobo,
        status: SavingsStatus.ACTIVE,
        frequency: data.frequency,
        startDate,
        endDate,
        unlockRule: data.unlockRule,
        deposit: {
          createMany: {
            data: deposits.map((d) => ({
              sequence: d.sequence,
              amountKobo: d.amountKobo,
              dueAt: d.dueAt,
            })),
          },
        },
      },
      include: { deposit: { orderBy: { sequence: "asc" } } },
    });
  }

  async getSaving(userId: string, data: SavingListDto) {
    const page = data.page ?? 1;
    const limit = data.limit ?? 15;
    const skip = (page - 1) * limit;

    let where: Prisma.SavingsGoalWhereInput = {
      userId,
    };

    if (data.status) {
      where.status = data.status;
    }

    const [goals, count] = await Promise.all([
      this.prisma.savingsGoal.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          name: true,
          status: true,
          targetKobo: true,
          frequency: true,
          unlockRule: true,
        },
      }),
      this.prisma.savingsGoal.count({ where }),
    ]);

    const goalIds = goals.map((g) => g.id);

    const [paidRows, nextSeqRows] = await Promise.all([
      this.prisma.savingsDeposit.groupBy({
        by: ["goalId"],
        where: { goalId: { in: goalIds }, status: InstallmentStatus.PAID },
        _sum: { amountKobo: true },
      }),
      this.prisma.savingsDeposit.groupBy({
        by: ["goalId"],
        where: {
          goalId: { in: goalIds },
          status: { not: InstallmentStatus.PAID },
        },
        _min: { sequence: true },
      }),
    ]);

    const nextDeposits =
      nextSeqRows.length === 0
        ? []
        : await this.prisma.savingsDeposit.findMany({
            where: {
              OR: nextSeqRows.map((r) => ({
                goalId: r.goalId,
                sequence: r._min.sequence!,
              })),
            },
            select: {
              goalId: true,
              amountKobo: true,
              dueAt: true,
              status: true,
            },
          });

    const paidByGoal = new Map(
      paidRows.map((r) => [r.goalId, r._sum.amountKobo ?? 0])
    );
    const nextByGoal = new Map(nextDeposits.map((d) => [d.goalId, d]));

    return {
      data: goals.map((g) => {
        const paidKobo = paidByGoal.get(g.id) ?? 0;
        const next = nextByGoal.get(g.id);
        return {
          ...g,
          paidKobo,
          progressPercent: this.progressPercent(paidKobo, g.targetKobo),
          nextUnpaidDeposit: next
            ? {
                amountKobo: next.amountKobo,
                dueAt: next.dueAt,
                status: next.status,
              }
            : null,
        };
      }),
      page,
      totalPages: Math.ceil(count / limit),
    };
  }

  async getSavingId(userId: string, savingId: string) {
    const goals = await this.prisma.savingsGoal.findFirst({
      where: {
        id: savingId,
        userId,
      },
      include: {
        deposit: {
          select: {
            id: true,
            amountKobo: true,
            sequence: true,
            status: true,
            paidAt: true,
            dueAt: true,
          },
          orderBy: { sequence: "asc" },
        },
      },
    });

    if (!goals) throw new NotFoundException("unable to find saving goal");

    const paidKobo = goals.deposit
      .filter((d) => d.status === InstallmentStatus.PAID)
      .reduce((sum, d) => sum + d.amountKobo, 0);

    return {
      ...goals,
      paidKobo,
      progressPercent: this.progressPercent(paidKobo, goals.targetKobo),
    };
  }
}
