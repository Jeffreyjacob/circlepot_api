import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from "@nestjs/common";
import { SavingService } from "./savings.service";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { CreateSavingGoalDto } from "./dto/create-goal.dto";
import { SavingListDto } from "./dto/list-goals.dto";
import { SavingPaymentService } from "./savings-payments.service";

@Controller("savings")
@UseGuards(JwtAuthGuard)
export class SavingController {
  constructor(
    private readonly savingService: SavingService,
    private readonly savingPaymentService: SavingPaymentService
  ) {}

  @Post()
  createSavingGoal(
    @CurrentUser() user: { id: string },
    @Body() dto: CreateSavingGoalDto
  ) {
    return this.savingService.createSavingGoal(user.id, dto);
  }

  @Get()
  getSavingGoals(
    @CurrentUser() user: { id: string },
    @Query() query: SavingListDto
  ) {
    return this.savingService.getSaving(user.id, query);
  }

  @Get(":id")
  getSavingById(
    @CurrentUser() user: { id: string },
    @Param("id", ParseUUIDPipe) id: string
  ) {
    return this.savingService.getSavingId(user.id, id);
  }

  @Post("")
  initiate(
    @CurrentUser() user: { id: string },
    @Param("id", ParseUUIDPipe) id: string,
    @Param("depositId", ParseUUIDPipe) depositId: string
  ) {
    return this.savingPaymentService.initiate(user.id, id, depositId);
  }
}
