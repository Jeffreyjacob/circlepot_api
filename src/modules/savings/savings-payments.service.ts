import {
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { PrismaService } from "../../infra/database/database.service";
import {
  InstallmentStatus,
  PaymentStatus,
  SavingsStatus,
} from "../../generated/prisma/enums";
import { Paystackclient } from "../../infra/paystack/paystack.client";
import { ConfigService } from "@nestjs/config";
import { randomUUID } from "crypto";
import { translate } from "../payout-accounts/payout-account.service";

const REUSE_WINDOW_MS = 25 * 60 * 1000;
const IN_FLIGHT_MS = 30_000;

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

      if (locked.length === 0) throw new NotFoundException("deposit not found");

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
          "this saving goal is not running, saving is complete, cancelled or target has been reached"
        );
      }

      if (deposit.status === InstallmentStatus.PAID) {
        throw new ConflictException("this deposit is already paid");
      }

      if (deposit.goal.startDate > new Date()) {
        throw new ConflictException("this saving goal has not yet started");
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
}
