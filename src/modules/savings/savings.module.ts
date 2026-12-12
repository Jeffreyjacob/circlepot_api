import { Module } from "@nestjs/common";
import { PrismaService } from "../../infra/database/database.service";
import { SavingService } from "./savings.service";
import { SavingController } from "./savings.controller";
import { SavingPaymentService } from "./savings-payments.service";
import { SavingPayoutServices } from "./savings-payout.service";
import { SavingReminderService } from "./savings-reminders.service";

@Module({
  imports: [PrismaService],
  providers: [SavingService, SavingPaymentService, SavingPayoutServices],
  controllers: [SavingController],
  exports: [SavingReminderService],
})
export class SavingModule {}
