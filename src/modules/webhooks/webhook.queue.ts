import { InjectQueue } from "@nestjs/bullmq";
import { Injectable } from "@nestjs/common";
import { Queue } from "bullmq";
import { WEBHOOK_QUEUE } from "./webhooks.constants";
import { WEBHOOK_QUEUE_ATTEMPT_COUNT } from "./sweeper/sweeper.constant";

@Injectable()
export class WebhookQueueService {
  constructor(
    @InjectQueue(WEBHOOK_QUEUE)
    private readonly queue: Queue<{ webhookEventId: string }>
  ) {}

  enqueue(webhookEventId: string) {
    return this.queue.add(
      "process",
      { webhookEventId },
      {
        jobId: webhookEventId,
        attempts: WEBHOOK_QUEUE_ATTEMPT_COUNT,
        backoff: { type: "exponential", delay: 10_000 },
        removeOnComplete: true,
        removeOnFail: { age: 7 * 24 * 3600 },
      }
    );
  }
}
