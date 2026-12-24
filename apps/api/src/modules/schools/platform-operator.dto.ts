import { IsEmail, IsEnum } from "class-validator";
import { PlatformOperatorRole } from "@prisma/client";

export class InvitePlatformOperatorDto {
  @IsEmail()
  email!: string;

  @IsEnum(PlatformOperatorRole)
  role!: PlatformOperatorRole;
}

export class UpdatePlatformOperatorRoleDto {
  @IsEnum(PlatformOperatorRole)
  role!: PlatformOperatorRole;
}
