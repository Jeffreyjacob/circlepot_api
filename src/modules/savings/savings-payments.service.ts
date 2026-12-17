import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "../../infra/database/database.service";
import {
  InstallmentStatus,
  LedgerType,
  PaymentStatus,
  SavingsStatus,
} from "../../generated/prisma/enums";
import { Paystackclient } from "../../infra/paystack/paystack.client";
import { ConfigService } from "@nestjs/config";
import { randomUUID } from "crypto";
import { translate } from "../payout-accounts/payout-account.service";
import { PaystackApiError } from "../../infra/paystack/paystack.error";

const REUSE_WINDOW_MS = 25 * 60 * 1000;
const IN_FLIGHT_MS = 30_000;
export type ConfirmOutCome =
  | "confirmed"
  | "already_confirmed"
  | "duplicate"
  | "failed"
  | "amount_mismatch"
  | "not_paid_yet"
  | "unknown_reference";

type Reserved =
  | {
      kind: "reuse";
      reference: string;
      authorizationUrl: string;
      amountKobo: number;
    }
  | {
      kind: "new";
      paymentId: string;
      amountKobo: number;
      email: string;
      reference: string;
      depositId: string;
    };

@Injectable()
export class SavingPaymentService {
  private readonly logger = new Logger(SavingPaymentService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly paystack: Paystackclient,
    private readonly configService: ConfigService
  ) {}

  async initiate(
    userId: string,
    savingGoalId: string,
    savingDepositId: string
  ) {
    const reserved = await this.reserve(userId, savingDepositId, savingGoalId);
    if (reserved.kind === "reuse") {
      return {
        reference: reserved.reference,
        authorizationUrl: reserved.authorizationUrl,
        amountKobo: reserved.amountKobo,
      };
    }

    try {
      const init = await this.paystack.initializeTransaction({
        email: reserved.email,
        amountKobo: reserved.amountKobo,
        reference: reserved.reference,
        callbackUrl: `${this.configService.getOrThrow<string>("FRONTEND_URL")}/payments/callback`,
        metadata: {
          paymentId: reserved.paymentId,
          depositId: reserved.depositId,
        },
      });

      await this.prisma.payment.update({
        where: { id: reserved.paymentId },
        data: { authorizationUrl: init.authorization_url },
      });

      return {
        reference: reserved.reference,
        authorizationUrl: init.authorization_url,
        amountKobo: reserved.amountKobo,
      };
    } catch (error: any) {
      await this.prisma.payment.update({
        where: { id: reserved.paymentId },
        data: { status: PaymentStatus.FAILED },
      });
      translate(error, "We could not start this payment");
    }
  }

  private async reserve(
    userId: string,
    depositId: string,
    goalId: string
  ): Promise<Reserved> {
    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT i.id FROM "SavingsDeposit" i
      JOIN "SavingsGoal" s ON s.id = i."goalId"
      WHERE i.id = ${depositId}  AND i."goalId" = ${goalId} AND s."userId" = ${userId}
      FOR UPDATE OF i
      `;

      if (locked.length === 0) throw new NotFoundException("Deposit not found");

      const deposit = await tx.savingsDeposit.findUniqueOrThrow({
        where: { id: depositId, goalId },
        include: {
          goal: {
            select: {
              status: true,
              startDate: true,
              user: {
                select: { id: true, email: true },
              },
            },
          },
        },
      });

      if (deposit.goal.status !== SavingsStatus.ACTIVE) {
        throw new ConflictException(
          "This savings goal is not active. It is complete, cancelled, or the target was reached."
        );
      }

      if (deposit.status === InstallmentStatus.PAID) {
        throw new ConflictException("This deposit is already paid");
      }

      if (deposit.goal.startDate > new Date()) {
        throw new ConflictException("This savings goal has not started yet");
      }

      const amountKobo = deposit.amountKobo;
      if (amountKobo <= 0) {
        throw new ConflictException("Nothing to pay this deposit");
      }

      const recent = await tx.payment.findFirst({
        where: {
          savingsDepositId: depositId,
          status: PaymentStatus.INITIATED,
          amountKobo,
          createdAt: { gt: new Date(Date.now() - REUSE_WINDOW_MS) },
        },
        orderBy: { createdAt: "desc" },
      });

      if (recent) {
        if (recent.authorizationUrl) {
          return {
            kind: "reuse",
            reference: recent.reference,
            authorizationUrl: recent.authorizationUrl,
            amountKobo,
          };
        }
        const ageMs = Date.now() - recent.createdAt.getTime();

        if (ageMs < IN_FLIGHT_MS) {
          throw new ConflictException(
            "Your payment is being prepared, please try again in a few seconds"
          );
        }

        await tx.payment.update({
          where: { id: recent.id },
          data: { status: PaymentStatus.FAILED },
        });
      }

      const reference = `cp-${randomUUID()}`;
      const payment = await tx.payment.create({
        data: {
          savingsDepositId: depositId,
          reference,
          amountKobo,
          status: PaymentStatus.INITIATED,
        },
      });

      return {
        kind: "new",
        paymentId: payment.id,
        amountKobo,
        reference,
        email: deposit.goal.user.email,
        depositId,
      };
    });
  }

  async confirmReference(
    reference: string,
    userId?: string
  ): Promise<ConfirmOutCome> {
    let verified;
    try {
      verified = await this.paystack.verifyTransaction(reference);
    } catch (error: any) {
      if (
        error instanceof PaystackApiError &&
        (error.httpStatus === 404 || error.httpStatus === 400)
      ) {
        return "unknown_reference";
      }
      throw error;
    }

    return this.prisma.$transaction(
      async (tx): Promise<ConfirmOutCome> => {
        const found = await tx.payment.findFirst({
          where: {
            reference,
            ...(userId ? { savingsDeposit: { goal: { userId } } } : {}),
          },
          include: {
            savingsDeposit: {
              select: {
                goalId: true,
              },
            },
          },
        });

        const goalId = found?.savingsDeposit?.goalId;
        if (!found || !goalId) return "unknown_reference";

        const grouplocked = await tx.$queryRaw<
          { id: string }[]
        >`SELECT id FROM "SavingsGoal" WHERE id = ${goalId} FOR UPDATE`;

        if (grouplocked.length === 0) return "unknown_reference";

        const locked = await tx.$queryRaw<
          {
            id: string;
          }[]
        >` SELECT id FROM "Payment" WHERE reference = ${reference} FOR UPDATE`;

        if (locked.length === 0) return "unknown_reference";

        const payment = await tx.payment.findUniqueOrThrow({
          where: { id: found.id },
        });

        if (
          payment.status === PaymentStatus.SUCCESS ||
          payment.status === PaymentStatus.DUPLICATE
        ) {
          return "already_confirmed";
        }

        if (verified.status !== "success") {
          if (verified.status === "failed") {
            await tx.payment.update({
              where: { id: payment.id },
              data: { status: PaymentStatus.FAILED },
            });

            return "failed";
          }
          return "not_paid_yet";
        }

        if (
          verified.amount !== payment.amountKobo ||
          verified.currency !== "NGN"
        ) {
          await tx.payment.update({
            where: { id: payment.id },
            data: { status: PaymentStatus.FAILED },
          });
          this.logger.error(
            `Amount mismatch on ${reference}: expected ${payment.amountKobo},Paystack say ${verified.amount} ${verified.currency}`
          );

          return "amount_mismatch";
        }

        await tx.$queryRaw`SELECT id FROM "SavingsDeposit" WHERE id = ${payment.savingsDepositId} FOR UPDATE`;

        const savingDeposit = await tx.savingsDeposit.findUniqueOrThrow({
          where: { id: payment.savingsDepositId! },
          include: {
            goal: {
              select: { id: true, user: { select: { id: true, email: true } } },
            },
          },
        });

        const now = new Date();

        if (savingDeposit.status === InstallmentStatus.PAID) {
          await tx.payment.update({
            where: { id: payment.id },
            data: {
              status: PaymentStatus.DUPLICATE,
              providerTransactionId: String(verified.id),
              paidAt: now,
            },
          });

          this.logger.warn(
            `Duplicate payment ${reference} for saving deposit ${savingDeposit.id}: needs a refund`
          );

          return "duplicate";
        }

        await tx.payment.update({
          where: { id: payment.id },
          data: {
            status: PaymentStatus.SUCCESS,
            providerTransactionId: String(verified.id),
            paidAt: now,
          },
        });

        await tx.savingsDeposit.update({
          where: { id: savingDeposit.id },
          data: { status: InstallmentStatus.PAID, paidAt: now },
        });

        await tx.ledgerEntry.create({
          data: {
            idempotencyKey: `payment:${payment.id}:saving_deposit`,
            savingsGoalId: savingDeposit.goal.id,
            userId: savingDeposit.goal.user.id,
            type: LedgerType.SAVINGS_DEPOSIT,
            amountKobo: savingDeposit.amountKobo,
            paymentId: payment.id,
          },
        });

        const remaining = await tx.savingsDeposit.count({
          where: {
            goalId: savingDeposit.goal.id,
            status: { not: InstallmentStatus.PAID },
          },
        });

        if (remaining === 0) {
          await tx.savingsGoal.updateMany({
            where: {
              id: savingDeposit.goal.id,
              status: SavingsStatus.ACTIVE,
            },
            data: {
              status: SavingsStatus.TARGET_REACHED,
              targetReachedAt: now,
            },
          });
        }

        return "confirmed";
      },
      {
        timeout: 15_000,
      }
    );
  }
}
