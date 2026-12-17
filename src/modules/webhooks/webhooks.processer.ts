import { Processor, WorkerHost } from "@nestjs/bullmq";
import { WEBHOOK_QUEUE } from "./webhooks.constants";
import { Logger } from "@nestjs/common";
import { PrismaService } from "../../infra/database/database.service";
import { PaymentConfirmationService } from "../payments/payment-confirmation.service";
import { SavingPaymentService } from "../savings/savings-payments.service";
import { Job } from "bullmq";
import { WebhookStatus } from "../../generated/prisma/enums";
import { PayoutsService } from "../payouts/payout.service";
import { WEBHOOK_QUEUE_ATTEMPT_COUNT } from "./sweeper/sweeper.constant";

interface StoredPayload {
  data?: { reference?: unknown; transfer_code?: unknown };
}

@Processor(WEBHOOK_QUEUE)
export class WebhooksProcessor extends WorkerHost {
  private readonly logger = new Logger(WebhooksProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly confirmation: PaymentConfirmationService,
    private readonly savingsConfirmation: SavingPaymentService,
    private readonly payoutService: PayoutsService
  ) {
    super();
  }

  async process(job: Job<{ webhookEventId: string }>): Promise<void> {
    const event = await this.prisma.webhookEvent.findUnique({
      where: { id: job.data.webhookEventId },
    });

    if (!event) {
      this.logger.warn(`Webhook event ${job.data.webhookEventId} not found`);
      return;
    }

    if (event.status === WebhookStatus.PROCESSED) return;

    await this.prisma.webhookEvent.update({
      where: { id: event.id },
      data: { attempts: { increment: 1 } },
    });

    try {
      await this.handle(
        event.eventType,
        event.payload as unknown as StoredPayload
      );
      await this.prisma.webhookEvent.update({
        where: { id: event.id },
        data: { status: WebhookStatus.PROCESSED, processedAt: new Date() },
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const isLastTry = job.attemptsMade + 1 >= WEBHOOK_QUEUE_ATTEMPT_COUNT;
      await this.prisma.webhookEvent.update({
        where: { id: event.id },
        data: isLastTry
          ? { status: WebhookStatus.FAILED, error: message }
          : { error: message },
      });

      if (isLastTry) {
        this.logger.error(
          `Webhook ${event.id} (${event.eventType}) gave up after ${WEBHOOK_QUEUE_ATTEMPT_COUNT} tries: ${message}`
        );
      }

      throw error;
    }
  }

  private async handle(eventType: string, payload: StoredPayload) {
    switch (eventType) {
      case "charge.success": {
        const reference = payload.data?.reference;
        if (typeof reference !== "string") return;
        const payment = await this.prisma.payment.findUnique({
          where: { reference },
          select: { savingsDepositId: true },
        });
        const outcome = payment?.savingsDepositId
          ? await this.savingsConfirmation.confirmReference(reference)
          : await this.confirmation.confirmReference(reference);
        this.logger.log(`charge.success handled: ${outcome}`);
        if (outcome === "not_paid_yet") {
          throw new Error(
            "Paystack does not show this payment as succcessful yet"
          );
        }
        return;
      }
      case "transfer.success":
      case "transfer.failed":
      case "transfer.reversed": {
        const reference = payload.data?.reference;
        if (typeof reference !== "string") return;
        const code = payload.data?.transfer_code;

        const outcome =
          eventType === "transfer.success"
            ? "success"
            : eventType === "transfer.failed"
              ? "failed"
              : "reversed";

        const result = await this.payoutService.applyTransferResult(
          reference,
          outcome,
          typeof code === "string" ? code : undefined
        );
        this.logger.log(`${eventType} handled: ${result}`);
        return;
      }
      default:
        return; // events we don't use yet (transfer. * arrives with payouts)
    }
  }
}
