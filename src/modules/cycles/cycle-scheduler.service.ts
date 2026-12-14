import { Injectable, OnApplicationBootstrap } from "@nestjs/common";
import { CYCLE_QUEUE } from "./cycles.constants";
import { Queue } from "bullmq";
import { InjectQueue } from "@nestjs/bullmq";
import { ConfigService } from "@nestjs/config";

@Injectable()
export class CycleSchedulerService implements OnApplicationBootstrap {
  constructor(
    @InjectQueue(CYCLE_QUEUE) private readonly queue: Queue,
    private readonly config: ConfigService
  ) {}

  async onApplicationBootstrap() {
    const every = Number(this.config.get("ENGINE_TICK_MS") ?? 60_000);
    await this.queue.upsertJobScheduler(
      "cycle-tick",
      { every },
      {
        name: "tick",
        opts: { removeOnComplete: true, removeOnFail: { count: 50 } },
      }
    );
  }
}
