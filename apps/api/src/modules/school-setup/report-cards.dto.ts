import { IsString, IsUUID, MaxLength } from "class-validator";

export class GenerateReportCardsDto {
  @IsUUID() classArmId!: string;
  @IsUUID() termId!: string;
}

export class ReportCardCommentDto {
  @IsString() @MaxLength(3000) comment!: string;
}

export class PublishReportCardsDto extends GenerateReportCardsDto {}
