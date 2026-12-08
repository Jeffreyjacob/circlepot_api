import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import { PayoutsService } from "./payout.service";
import { JwtAuthGuard } from "../../common/guards/jwt-auth.guard";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { getPayoutHistoryDto } from "./dto/payout.dto";

@Controller("payouts")
@UseGuards(JwtAuthGuard)
export class PayoutController {
  constructor(private readonly payoutService: PayoutsService) {}

  @Get("/mine")
  getMine(
    @CurrentUser() user: { id: string },
    @Query() query: getPayoutHistoryDto
  ) {
    return this.payoutService.getPayoutHistory(user.id, query);
  }
}
