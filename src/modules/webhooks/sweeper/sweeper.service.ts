import { InjectQueue } from "@nestjs/bullmq";
import { Injectable, Logger } from "@nestjs/common";
import { Queue } from "bullmq";
import { WEBHOOK_QUEUE } from "../webhooks.constants";
import { PrismaService } from "../../../infra/database/database.service";
import { WebhookStatus } from "../../../generated/prisma/enums";
import { WEBHOOK_QUEUE_ATTEMPT_COUNT } from "./sweeper.constant";

const SWEEPER_MIN_MS = 5 * 60 * 1000;
const SWEEPER_TAKE = 10;

@Injectable()
export class WebhookSweeperService {
  private readonly logger = new Logger(WebhookSweeperService.name);
  constructor(
    private readonly prisma: PrismaService,
    @InjectQueue(WEBHOOK_QUEUE)
    private readonly queue: Queue<{ webhookEventId: string }>
  ) {}

  private async enqueue(event: {
    id: string;
    status: WebhookStatus;
    attempts: number;
  }) {
    try {
      await this.queue.add(
        "process",
        { webhookEventId: event.id },
        {
          jobId: event.id,
          attempts: WEBHOOK_QUEUE_ATTEMPT_COUNT,
          backoff: { type: "exponential", delay: 10_000 },
          removeOnComplete: true,
          removeOnFail: { age: 7 * 24 * 3600 },
        }
      );
    } catch (error: any) {
      this.logger.error(error instanceof Error ? error.message : String(error));
    }
  }

  async sweeper() {
    const cutoff = new Date(Date.now() - SWEEPER_MIN_MS);
    const stuck = await this.prisma.webhookEvent.findMany({
      where: {
        OR: [
          {
            status: WebhookStatus.RECIEVED,
          },
        ],
        recievedAt: { lt: cutoff },
      },
      orderBy: { recievedAt: "asc" },
      take: SWEEPER_TAKE,
    });

    for (const s of stuck) {
      await this.enqueue({
        id: s.id,
        status: s.status,
        attempts: s.attempts,
      });
    }

    this.logger.log({
      stuck: stuck.length,
    });
  }
}
