import { Equals, IsBoolean, IsString, IsUUID, MaxLength, MinLength } from "class-validator";

export class RequestExternalTransferDto {
  @IsUUID() studentId!: string;
  @IsUUID() destinationSchoolId!: string;
  @IsString() @MinLength(8) @MaxLength(500) reason!: string;
}

export class CompleteExternalTransferDto {
  @Equals(true) releaseApproved!: boolean;
  @IsString() @MinLength(8) @MaxLength(500) decisionNote!: string;
}

export class CancelExternalTransferDto {
  @IsString() @MinLength(8) @MaxLength(500) decisionNote!: string;
}

export class AcceptExternalTransferDto {
  @IsUUID() classArmId!: string;
  @IsString() @MinLength(8) @MaxLength(500) decisionNote!: string;
}

export class ExternalTransferPolicyDto {
  @IsBoolean() requireExternalTransferAcknowledgement!: boolean;
}
