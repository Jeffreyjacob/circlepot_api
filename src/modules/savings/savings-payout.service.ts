import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "../../infra/database/database.service";
import {
  LedgerType,
  PayoutStatus,
  PayoutType,
  SavingsStatus,
} from "../../generated/prisma/enums";

type WithdrawOutcome =
  | {
      kind: "ok";
      payout: { id: string; status: PayoutStatus; amountKobo: number };
    }
  | {
      kind:
        "not_found" | "target_not_reached" | "no_payout_account" | "mismatch";
    };
@Injectable()
export class SavingPayoutServices {
  private readonly logger = new Logger(SavingPayoutServices.name);
  constructor(private readonly prisma: PrismaService) {}

  async withdraw(userId: string, goalId: string) {
    const reference = `sp-${goalId}`;
    let result: WithdrawOutcome;
    try {
      result = await this.prisma.$transaction(
        async (tx): Promise<WithdrawOutcome> => {
          const locked = await tx.$queryRaw<
            { id: string; status: SavingsStatus; targetKobo: number }[]
          >`SELECT id, status,"targetKobo" FROM "SavingsGoal" WHERE id = ${goalId} AND "userId" = ${userId} FOR UPDATE`;

          if (locked.length === 0) return { kind: "not_found" };

          const goal = locked[0];
          if (goal.status !== SavingsStatus.TARGET_REACHED)
            return { kind: "target_not_reached" };

          const existing = await tx.payout.findFirst({
            where: {
              savingsGoalId: goal.id,
              type: PayoutType.SAVING_WITHDRAWAL,
            },
            select: { id: true, status: true, amountKobo: true },
          });

          if (existing) return { kind: "ok", payout: existing };

          const payoutAccount = await tx.payoutAccount.findFirst({
            where: {
              userId,
              isDefault: true,
              recipientCode: { not: null },
            },
          });

          if (!payoutAccount) return { kind: "no_payout_account" };

          const savingDeposit = await tx.ledgerEntry.aggregate({
            _sum: { amountKobo: true },
            where: { savingsGoalId: goal.id, type: LedgerType.SAVINGS_DEPOSIT },
          });

          const depositTotal = savingDeposit._sum.amountKobo ?? 0;

          if (depositTotal === 0 || depositTotal !== goal.targetKobo) {
            this.logger.error(
              `Saving withdraw mismatch: goal=${goal.id} ledger=${depositTotal} target=${goal.targetKobo} `
            );
            return { kind: "mismatch" };
          }

          const payout = await tx.payout.create({
            data: {
              type: PayoutType.SAVING_WITHDRAWAL,
              savingsGoalId: goal.id,
              amountKobo: depositTotal,
              heldKobo: 0,
              status: PayoutStatus.PENDING,
              payoutAccountId: payoutAccount.id,
              reference,
            },
            select: { id: true, status: true, amountKobo: true },
          });

          return {
            kind: "ok",
            payout,
          };
        }
      );
    } catch (error: any) {
      if (error?.code === "P2002") {
        const existing = await this.prisma.payout.findFirst({
          where: { savingsGoalId: goalId, type: PayoutType.SAVING_WITHDRAWAL },
          select: { id: true, status: true, amountKobo: true },
        });

        if (existing) {
          return {
            payoutId: existing.id,
            status: existing.status,
            amountKobo: existing.amountKobo,
          };
        }
      }
      throw error;
    }

    switch (result.kind) {
      case "not_found":
        throw new NotFoundException("Savings goal not found");
      case "target_not_reached":
        throw new ConflictException("This goal has not reached its target yet");
      case "no_payout_account":
        throw new BadRequestException("Add and verify a payout account first");
      case "mismatch":
        throw new ConflictException("This withdrawal needs manual review");
      case "ok":
        return {
          payoutId: result.payout.id,
          status: result.payout.status,
          amountKobo: result.payout.amountKobo,
        };
    }
  }
}
