import {
  IsEmail,
  IsArray,
  ArrayMaxSize,
  ArrayMinSize,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from "class-validator";

export class InviteTeacherDto {
  @IsEmail()
  @MaxLength(254)
  email!: string;
}

export class CreateStudentDto {
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  firstName!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(80)
  lastName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  studentNumber?: string;

  @IsUUID()
  classArmId!: string;
}

export class TransferStudentDto {
  @IsUUID()
  classArmId!: string;

  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class AssignTeacherDto {
  @IsUUID()
  teacherMembershipId!: string;

  @IsUUID()
  subjectOfferingId!: string;
}

export class LinkGuardianDto {
  @IsUUID()
  guardianMembershipId!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(40)
  relationship!: string;

  @IsObject()
  permissions!: Record<string, unknown>;
}

export class RevokeGuardianRelationshipDto {
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason?: string;
}

export class InviteGuardianDto {
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsUUID()
  studentId!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(40)
  relationship!: string;

  @IsObject()
  permissions!: Record<string, unknown>;
}

export class ImportPeopleDto {
  @IsIn(["students", "teachers"])
  type!: "students" | "teachers";

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @IsObject({ each: true })
  rows!: Record<string, unknown>[];
}
