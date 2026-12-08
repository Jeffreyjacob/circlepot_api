import { InjectQueue } from "@nestjs/bullmq";
import { Injectable, Logger } from "@nestjs/common";
import { Queue } from "bullmq";
import { WEBHOOK_QUEUE } from "../webhooks.constants";
import { PrismaService } from "../../../infra/database/database.service";
import { WebhookStatus } from "../../../generated/prisma/enums";
import { WEBHOOK_QUEUE_ATTEMPT_COUNT } from "./sweeper.constant";
import { WebhookQueueService } from "../webhook.queue";

const SWEEPER_MIN_MS = 5 * 60 * 1000;
const SWEEPER_TAKE = 10;

@Injectable()
export class WebhookSweeperService {
  private readonly logger = new Logger(WebhookSweeperService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly webhookQueue: WebhookQueueService
  ) {}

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
      try {
        await this.webhookQueue.enqueue(s.id);
      } catch (error: any) {
        this.logger.error(
          error instanceof Error ? error.message : String(error)
        );
      }
    }

    this.logger.log({
      stuck: stuck.length,
    });
  }
}
