import { Type } from "class-transformer";
import { ArrayMaxSize, IsArray, IsInt, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateNested } from "class-validator";

export class PeriodDto {
  @IsUUID() id!: string;
  @IsString() @MinLength(1) @MaxLength(60) name!: string;
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) start!: string;
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) end!: string;
  @IsInt() @Min(1) @Max(30) number!: number;
}
export class EntryDto {
  @IsUUID() id!: string;
  @IsUUID() periodId!: string;
  @IsUUID() assignmentId!: string;
  @IsInt() @Min(1) @Max(7) day!: number;
  @IsString() @MaxLength(80) room!: string;
}
export class CoverDto {
  @IsUUID() entryId!: string;
  @Matches(/^\d{4}-\d{2}-\d{2}$/) date!: string;
  @IsUUID() assignmentId!: string;
}
export class SaveTimetableDto {
  @IsInt() @Min(0) revision!: number;
  @IsArray() @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => PeriodDto) periods!: PeriodDto[];
  @IsArray() @ArrayMaxSize(1000) @ValidateNested({ each: true }) @Type(() => EntryDto) entries!: EntryDto[];
  @IsArray() @ArrayMaxSize(1000) @ValidateNested({ each: true }) @Type(() => CoverDto) covers!: CoverDto[];
}
export class PublishTimetableDto {
  @IsInt() @Min(0) revision!: number;
}
