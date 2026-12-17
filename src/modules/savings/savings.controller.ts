import {
  Body,
  Controller,
  Get,
  HttpCode,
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
import { ReferenceParams } from "../payments/dto/reference.params";
import { SavingPayoutServices } from "./savings-payout.service";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";

@ApiTags("savings")
@Controller("savings")
@UseGuards(JwtAuthGuard)
export class SavingController {
  constructor(
    private readonly savingService: SavingService,
    private readonly savingPaymentService: SavingPaymentService,
    private readonly savingPayoutService: SavingPayoutServices
  ) {}

  @ApiBearerAuth()
  @Post()
  createSavingGoal(
    @CurrentUser() user: { id: string },
    @Body() dto: CreateSavingGoalDto
  ) {
    return this.savingService.createSavingGoal(user.id, dto);
  }

  @ApiBearerAuth()
  @Get()
  getSavingGoals(
    @CurrentUser() user: { id: string },
    @Query() query: SavingListDto
  ) {
    return this.savingService.getSaving(user.id, query);
  }

  @ApiBearerAuth()
  @Get(":id")
  getSavingById(
    @CurrentUser() user: { id: string },
    @Param("id", ParseUUIDPipe) id: string
  ) {
    return this.savingService.getSavingId(user.id, id);
  }

  @ApiBearerAuth()
  @Post(":id/deposits/:depositId/pay")
  @HttpCode(200)
  initiate(
    @CurrentUser() user: { id: string },
    @Param("id", ParseUUIDPipe) id: string,
    @Param("depositId", ParseUUIDPipe) depositId: string
  ) {
    return this.savingPaymentService.initiate(user.id, id, depositId);
  }

  @ApiBearerAuth()
  @Post(":reference/verify")
  @HttpCode(200)
  confirmReference(
    @CurrentUser() user: { id: string },
    @Param() params: ReferenceParams
  ) {
    return this.savingPaymentService.confirmReference(
      params.reference,
      user.id
    );
  }

  @ApiBearerAuth()
  @Post(":id/withdraw")
  withdraw(
    @CurrentUser() user: { id: string },
    @Param("id", ParseUUIDPipe) id: string
  ) {
    return this.savingPayoutService.withdraw(user.id, id);
  }
}
