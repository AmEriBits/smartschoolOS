import { Equals, IsDateString, IsEnum, IsOptional, IsString, IsUUID, MaxLength, MinLength } from "class-validator";
import { SchoolTransferKind } from "@prisma/client";

export class CreateSchoolTransferDto {
  @IsEnum(SchoolTransferKind)
  kind!: SchoolTransferKind;

  @IsUUID()
  sourceSchoolId!: string;

  @IsUUID()
  targetSchoolId!: string;

  @IsOptional()
  @IsUUID()
  sourceStudentId?: string;

  @IsOptional()
  @IsUUID()
  sourceTeacherMembershipId?: string;

  @IsOptional()
  @IsUUID()
  targetClassArmId?: string;

  @Equals(true)
  sourceAgreementAccepted!: boolean;

  @IsDateString()
  effectiveAt!: string;

  @IsString()
  @MinLength(20)
  @MaxLength(2000)
  agreementTerms!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(500)
  reason!: string;
}

export class ReviewSchoolTransferDto {
  @IsString()
  @MinLength(8)
  @MaxLength(500)
  note!: string;
}

export class AcceptSchoolTransferDto extends ReviewSchoolTransferDto {
  @IsOptional()
  @IsUUID()
  targetClassArmId?: string;

  @Equals(true)
  agreementAccepted!: boolean;
}
