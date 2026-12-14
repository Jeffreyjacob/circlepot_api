import { Injectable, Logger, OnApplicationBootstrap } from "@nestjs/common";
import { InjectQueue } from "@nestjs/bullmq";
import { Queue } from "bullmq";
import { WEBHOOK_SWEEPER_QUEUE } from "./sweeper.constant";
import { ConfigService } from "@nestjs/config";

@Injectable()
export class WebhookSweeperSchedule implements OnApplicationBootstrap {
  constructor(
    @InjectQueue(WEBHOOK_SWEEPER_QUEUE) private readonly queue: Queue,
    private readonly config: ConfigService
  ) {}

  async onApplicationBootstrap() {
    const every = Number(this.config.get("ENGINE_TICK_MS") ?? 60_000);
    await this.queue.upsertJobScheduler(
      "webhook-sweeper",
      { every },
      {
        name: "webhook_sweeper",
        opts: { removeOnComplete: true, removeOnFail: { count: 50 } },
      }
    );
  }
}
