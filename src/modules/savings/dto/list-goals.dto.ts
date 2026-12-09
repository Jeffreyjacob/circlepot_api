import { IsEnum, IsInt, IsOptional, Max, Min } from "class-validator";
import { SavingsStatus } from "../../../generated/prisma/enums";

export class SavingListDto {
  @IsOptional()
  @IsEnum(SavingsStatus)
  status: SavingsStatus;

  @IsOptional()
  @IsInt()
  @Min(1)
  page: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(50)
  limit: number;
}
