import { Module } from "@nestjs/common";
import { SavingService } from "./savings.service";
import { SavingController } from "./savings.controller";
import { SavingPaymentService } from "./savings-payments.service";
import { SavingPayoutServices } from "./savings-payout.service";
import { SavingReminderService } from "./savings-reminders.service";
import { DatabaseModue } from "../../infra/database/database.modules";
import { MailModule } from "../mail/mail.module";
import { PaystackModule } from "../../infra/paystack/paystack.module";

@Module({
  imports: [DatabaseModue, MailModule, PaystackModule],
  providers: [
    SavingService,
    SavingPaymentService,
    SavingPayoutServices,
    SavingReminderService,
  ],
  controllers: [SavingController],
  exports: [SavingReminderService, SavingPaymentService],
})
export class SavingModule {}
