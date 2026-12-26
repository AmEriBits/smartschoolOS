import {
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from "class-validator";

export class CreateSchoolApplicationDto {
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  organisationName!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(160)
  schoolName!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(160)
  firstCampusName!: string;

  @IsString()
  @MinLength(5)
  @MaxLength(240)
  schoolAddress!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(160)
  location!: string;

  @IsIn(["Primary school", "Secondary school", "K–12 school", "Other"])
  schoolType!: string;

  @IsIn(["Private", "Public", "Faith-based", "Community/NGO", "Other"])
  ownershipType!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  registrationNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(253)
  officialDomain?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(160)
  contactName!: string;

  @IsString()
  @MinLength(7)
  @MaxLength(32)
  contactPhone!: string;

  @IsEmail()
  @MaxLength(254)
  administratorEmail!: string;
}

export class RejectSchoolApplicationDto {
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class SaveSchoolApplicationDraftDto {
  @IsOptional()
  @IsString()
  @MaxLength(160)
  organisationName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  schoolName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  firstCampusName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  schoolAddress?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  location?: string;

  @IsOptional()
  @IsIn(["Primary school", "Secondary school", "K–12 school", "Other"])
  schoolType?: string;

  @IsOptional()
  @IsIn(["Private", "Public", "Faith-based", "Community/NGO", "Other"])
  ownershipType?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  registrationNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(253)
  officialDomain?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  contactName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  contactPhone?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(254)
  administratorEmail?: string;
}

export class CreateOrganisationSchoolApplicationDto {
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  schoolName!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(160)
  firstCampusName!: string;

  @IsString()
  @MinLength(5)
  @MaxLength(240)
  schoolAddress!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(160)
  location!: string;

  @IsIn(["Primary school", "Secondary school", "K–12 school", "Other"])
  schoolType!: string;

  @IsIn(["Private", "Public", "Faith-based", "Community/NGO", "Other"])
  ownershipType!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  registrationNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(253)
  officialDomain?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(160)
  contactName!: string;

  @IsString()
  @MinLength(7)
  @MaxLength(32)
  contactPhone!: string;

  @IsEmail()
  @MaxLength(254)
  administratorEmail!: string;
}

export class CreateTeacherSchoolAccessGrantDto {
  @IsUUID()
  teacherMembershipId!: string;

  @IsUUID()
  targetSchoolId!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsUUID("all", { each: true })
  campusIds!: string[];

  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsUUID("all", { each: true })
  classArmIds!: string[];

  @IsOptional()
  @IsBoolean()
  includeClassRosters?: boolean;

  @IsDateString()
  expiresAt!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(500)
  reason!: string;
}

export class UpdatePlatformSchoolIdentityDto {
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  name!: string;

  @IsUUID()
  organisationId!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(500)
  reason!: string;
}

export class ActivateSchoolDto {
  @IsBoolean()
  discoverable!: boolean;
}

export class SchoolLifecycleReasonDto {
  @IsString()
  @MinLength(8)
  @MaxLength(500)
  reason!: string;
}

export class AcceptInvitationDto {
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  schoolSlug!: string;

  @IsIn(["school-admin", "teacher", "student", "parent"])
  role!: string;
}
