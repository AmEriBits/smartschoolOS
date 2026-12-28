import { Type } from "class-transformer";
import { CoverageStatus } from "@prisma/client";
import { ArrayMaxSize, IsArray, IsEnum, IsInt, IsOptional, IsString, IsUUID, MaxLength, Min, MinLength, ValidateNested } from "class-validator";

export class CurriculumTopicDto {
  @IsString() @MinLength(1) @MaxLength(160) title!: string;
  @IsString() @MaxLength(3000) objectives!: string;
}
export class CurriculumDraftDto {
  @IsString() @MinLength(1) @MaxLength(160) title!: string;
  @IsString() @MaxLength(5000) overview!: string;
  @IsArray() @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => CurriculumTopicDto)
  topics!: CurriculumTopicDto[];
}
export class CreateCurriculumDto extends CurriculumDraftDto {
  @IsUUID() gradeId!: string;
  @IsUUID() subjectId!: string;
  @IsUUID() termId!: string;
}
export class UpdateCurriculumDto extends CurriculumDraftDto {
  @IsInt() @Min(0) revision!: number;
}
export class CurriculumRevisionDto {
  @IsInt() @Min(0) revision!: number;
}
export class CoverageDto {
  @IsEnum(CoverageStatus) status!: CoverageStatus;
  @IsOptional() @IsString() @MaxLength(3000) notes?: string;
}
