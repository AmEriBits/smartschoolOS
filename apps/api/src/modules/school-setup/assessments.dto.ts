import { Type } from "class-transformer";
import { ArrayMaxSize, ArrayMinSize, IsArray, IsEnum, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength, ValidateNested } from "class-validator";
import { AssessmentKind } from "@prisma/client";

export class CreateAssessmentDto {
  @IsUUID() assignmentId!: string;
  @IsEnum(AssessmentKind) kind!: AssessmentKind;
  @IsString() @MinLength(2) @MaxLength(120) title!: string;
  @IsString() @MinLength(2) @MaxLength(10000) instructions!: string;
  @IsInt() @Min(1) @Max(1000) maxScore!: number;
  @IsOptional() @IsString() @MaxLength(30) dueAt?: string;
}

export class SubmitAssessmentDto {
  @IsString() @MinLength(1) @MaxLength(20000) response!: string;
}

export class MarkAssessmentResultDto {
  @IsInt() @Min(0) @Max(1000) score!: number;
  @IsOptional() @IsString() @MaxLength(4000) feedback?: string;
  @IsInt() @Min(1) version!: number;
}

export class GradingBandInputDto {
  @IsString() @MinLength(1) @MaxLength(20) label!: string;
  @IsInt() @Min(0) @Max(100) minPercent!: number;
  @IsInt() @Min(0) @Max(100) maxPercent!: number;
}

export class ReplaceGradingScaleDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(20)
  @ValidateNested({ each: true }) @Type(() => GradingBandInputDto)
  bands!: GradingBandInputDto[];
}
