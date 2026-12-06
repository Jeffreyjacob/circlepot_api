import { Injectable, Logger, OnApplicationBootstrap } from "@nestjs/common";
import { PrismaService } from "../../../infra/database/database.service";
import { InjectQueue } from "@nestjs/bullmq";
import { Queue } from "bullmq";
import { WEBHOOK_SWEEPER_QUEUE } from "./sweeper.constant";

@Injectable()
export class WebhookSweeperSchedule implements OnApplicationBootstrap {
  constructor(
    @InjectQueue(WEBHOOK_SWEEPER_QUEUE) private readonly queue: Queue
  ) {}

  async onApplicationBootstrap() {
    await this.queue.upsertJobScheduler(
      "webhook-sweeper",
      { every: 60_000 },
      {
        name: "webhook_sweeper",
        opts: { removeOnComplete: true, removeOnFail: { count: 50 } },
      }
    );
  }
}
