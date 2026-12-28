import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from "class-validator";

export const GENERATION_KINDS = ["LESSON", "QUIZ", "ASSIGNMENT", "EXPLANATION", "ACTIVITY"] as const;
export type GenerationKind = typeof GENERATION_KINDS[number];
export class GenerateTeachingDto {
  @IsUUID() assignmentId!: string;
  @IsOptional() @IsUUID() topicId?: string;
  @IsIn(GENERATION_KINDS) kind!: GenerationKind;
  @IsString() @MaxLength(2000) instructions!: string;
}
