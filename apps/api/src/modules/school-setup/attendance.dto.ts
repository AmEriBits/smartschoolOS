import { Type } from "class-transformer";
import { ArrayMaxSize, ArrayMinSize, IsArray, IsEnum, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateNested } from "class-validator";
import { AttendanceKind, AttendanceStatus } from "@prisma/client";

export class AttendanceMarkDto {
  @IsUUID() studentId!: string;
  @IsEnum(AttendanceStatus) status!: AttendanceStatus;
}

export class SubmitAttendanceDto {
  @IsOptional() @IsUUID() entryId?: string;
  @IsString() @MaxLength(10) date!: string;
  @IsEnum(AttendanceKind) kind!: AttendanceKind;
  @IsInt() @Min(0) @Max(30) period!: number;
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(500)
  @ValidateNested({ each: true }) @Type(() => AttendanceMarkDto)
  marks!: AttendanceMarkDto[];
}

export class CorrectAttendanceDto {
  @IsEnum(AttendanceStatus) status!: AttendanceStatus;
  @IsInt() @Min(1) version!: number;
  @IsString() @MaxLength(500) reason!: string;
}
