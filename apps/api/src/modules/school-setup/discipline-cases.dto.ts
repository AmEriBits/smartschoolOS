import { IsDateString, IsEnum, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from "class-validator";
import { StudentDisciplineKind } from "@prisma/client";

export class CreateDisciplineCaseDto {
  @IsUUID() studentId!: string;
  @IsEnum(StudentDisciplineKind) kind!: StudentDisciplineKind;
  @IsString() @MinLength(2) @MaxLength(80) category!: string;
  @IsDateString() incidentAt!: string;
  @IsDateString() startsAt!: string;
  @IsOptional() @IsDateString() endsAt?: string;
  @IsOptional() @IsDateString() reviewDueAt?: string;
  @IsString() @MinLength(8) @MaxLength(2000) reason!: string;
  @IsString() @MinLength(8) @MaxLength(1000) notice!: string;
}
export class DisciplineReviewDto {
  @IsIn(["UPHELD", "OVERTURNED"]) outcome!: "UPHELD" | "OVERTURNED";
  @IsString() @MinLength(8) @MaxLength(1000) notes!: string;
  @IsString() @MinLength(8) @MaxLength(1000) notice!: string;
  @IsOptional() @IsUUID() appealId?: string;
}
export class DisciplineAppealDto {
  @IsString() @MinLength(8) @MaxLength(2000) statement!: string;
}
