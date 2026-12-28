import { LessonPlanStatus } from "@prisma/client";
import { ArrayMaxSize, IsArray, IsBoolean, IsEnum, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength, Matches } from "class-validator";

export class LessonDraftDto {
  @IsUUID() assignmentId!: string;
  @IsOptional() @IsUUID() topicId?: string;
  @IsString() @MinLength(1) @MaxLength(160) title!: string;
  @IsString() @MaxLength(5000) objectives!: string;
  @IsString() @MaxLength(20000) teacherNotes!: string;
  @IsString() @MaxLength(10000) studentSummary!: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) lessonDate?: string;
  @IsInt() @Min(1) @Max(480) durationMinutes!: number;
  @IsEnum(LessonPlanStatus) status!: LessonPlanStatus;
  @IsBoolean() shared!: boolean;
  @IsArray() @ArrayMaxSize(30) @IsUUID("all", { each: true }) resourceIds!: string[];
}
export class UpdateLessonDto extends LessonDraftDto {
  @IsInt() @Min(0) revision!: number;
}
export class ResourceUploadDto {
  @IsString() @MinLength(1) @MaxLength(180) name!: string;
  @IsString() @MaxLength(1000) description!: string;
  @IsInt() @Min(1) @Max(20971520) sizeBytes!: number;
}
