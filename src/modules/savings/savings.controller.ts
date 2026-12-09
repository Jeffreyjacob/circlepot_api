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

@Controller("savings")
@UseGuards(JwtAuthGuard)
export class SavingController {
  constructor(private readonly savingService: SavingService) {}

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
}
