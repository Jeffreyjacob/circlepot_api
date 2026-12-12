import { Processor, WorkerHost } from "@nestjs/bullmq";
import { MAIL_QUEUE } from "./mail.constant";
import { MailService } from "./mail.service";
import { Job } from "bullmq";
import { MailJob } from "./mail.type";
import { verifyEmailTemplate } from "./templates/verify-email.template";
import { passwordChangedTemplate } from "./templates/password-changed.template";
import { resetPasswordTemplate } from "./templates/reset-password";
import { groupInviteTemplate } from "./templates/group-invite.template";
import { installmentDueSoon } from "./templates/installment-dueSoon";
import { installmentOverdue } from "./templates/installmentOverdue";
import {
  depositDueSoon,
  depositOverdue,
} from "./templates/saving-deposit.template";

@Processor(MAIL_QUEUE)
export class MailProcessor extends WorkerHost {
  constructor(private readonly mail: MailService) {
    super();
  }

  async process(job: Job<MailJob>): Promise<void> {
    const data = job.data;
    const { subject, html, text } = this.render(data);
    await this.mail.send(data.to, subject, html, text);
  }

  private render(data: MailJob) {
    switch (data.template) {
      case "verify-email":
        return verifyEmailTemplate({ name: data.name, url: data.url });
      case "password-changed":
        return passwordChangedTemplate({ name: data.name });
      case "reset-password":
        return resetPasswordTemplate({ name: data.name, url: data.url });
      case "group-invite":
        return groupInviteTemplate({ ...data });
      case "installment-dueSoon":
        return installmentDueSoon({
          name: data.name,
          dueAt: data.dueAt,
          group: data.group,
          amountKobo: data.amountKobo,
          url: data.url,
        });
      case "installment-overdue":
        return installmentOverdue({
          name: data.name,
          amountKobo: data.amountKobo,
          group: data.group,
          lateFeeKobo: data.lateFeeKobo,
          url: data.url,
        });
      case "saving-deposit-dueSoon":
        return depositDueSoon({
          name: data.name,
          amountKobo: data.amountKobo,
          goal: data.goal,
          dueAt: data.dueAt,
          url: data.url,
        });

      case "saving-deposit-overdue":
        return depositOverdue({
          name: data.name,
          amountKobo: data.amountKobo,
          goal: data.goal,
          url: data.url,
        });
    }
  }
}
