import { Equals, IsBoolean } from "class-validator";

export class AcceptInviteDto {
  @IsBoolean()
  @Equals(true, { message: "You must accept the group rules" })
  acceptRules!: boolean;
}
