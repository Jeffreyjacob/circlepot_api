import { Module } from "@nestjs/common";
import { PrismaService } from "../../infra/database/database.service";
import { SavingService } from "./savings.service";
import { SavingController } from "./savings.controller";
import { SavingPaymentService } from "./savings-payments.service";

@Module({
  imports: [PrismaService],
  providers: [SavingService, SavingPaymentService],
  controllers: [SavingController],
})
export class SavingModule {}
