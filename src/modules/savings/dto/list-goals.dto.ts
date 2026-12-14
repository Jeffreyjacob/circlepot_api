import { IsEnum, IsInt, IsOptional, Max, Min } from "class-validator";
import { SavingsStatus } from "../../../generated/prisma/enums";
import { Type } from "class-transformer";

export class SavingListDto {
  @IsOptional()
  @IsEnum(SavingsStatus)
  status?: SavingsStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}
