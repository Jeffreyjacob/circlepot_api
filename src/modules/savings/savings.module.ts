import { Module } from "@nestjs/common";
import { PrismaService } from "../../infra/database/database.service";
import { SavingService } from "./savings.service";
import { SavingController } from "./savings.controller";

@Module({
  imports: [PrismaService],
  providers: [SavingService],
  controllers: [SavingController],
})
export class SavingModule {}
