import { Processor, WorkerHost } from "@nestjs/bullmq";
import { WEBHOOK_SWEEPER_QUEUE } from "./sweeper.constant";
import { WebhookSweeperService } from "./sweeper.service";

@Processor(WEBHOOK_SWEEPER_QUEUE)
export class WebhookSweeperProcessor extends WorkerHost {
  constructor(private readonly webhookSweeper: WebhookSweeperService) {
    super();
  }

  async process(): Promise<any> {
    await this.webhookSweeper.sweeper();
  }
}
