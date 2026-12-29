import { FeePaymentMethod, FeePaymentStatus } from "@prisma/client";
import { IsDateString, IsEnum, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from "class-validator";

export class CreateFeeChargeDto {
  @IsString() @MaxLength(120) name!: string;
  @IsString() classArmId!: string;
  @IsString() termId!: string;
  @IsInt() @Min(1) @Max(100000000000) amountKobo!: number;
  @IsOptional() @IsDateString() dueAt?: string;
}

export class RecordFeePaymentDto {
  @IsString() feeChargeId!: string;
  @IsString() studentId!: string;
  @IsInt() @Min(1) @Max(100000000000) amountKobo!: number;
  @IsEnum(FeePaymentMethod) method!: FeePaymentMethod;
  @IsString() @MaxLength(120) reference!: string;
  @IsOptional() @IsString() @MaxLength(1000) note?: string;
}

export class ReconcileFeePaymentDto {
  @IsEnum(FeePaymentStatus) status!: FeePaymentStatus;
  @IsOptional() @IsString() @MaxLength(1000) note?: string;
}

export class InitializePaystackCheckoutDto {
  @IsUUID() feeChargeId!: string;
  @IsUUID() studentId!: string;
}

export class VerifyPaystackCheckoutDto {
  @IsString() @MaxLength(120) reference!: string;
}
