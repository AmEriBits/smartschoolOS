CREATE TYPE "EnrollmentStatus" AS ENUM ('ACTIVE', 'ENDED');

ALTER TABLE "StudentEnrollment"
ADD COLUMN "status" "EnrollmentStatus" NOT NULL DEFAULT 'ACTIVE',
ADD COLUMN "startsAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN "endsAt" TIMESTAMP(3),
ADD COLUMN "transferReason" TEXT,
ADD COLUMN "endedByAuthId" UUID;

DROP INDEX "StudentEnrollment_studentId_academicYearId_key";
CREATE UNIQUE INDEX "StudentEnrollment_one_active_per_year_key"
ON "StudentEnrollment"("studentId", "academicYearId")
WHERE "status" = 'ACTIVE'::"EnrollmentStatus";
CREATE INDEX "StudentEnrollment_studentId_academicYearId_status_idx"
ON "StudentEnrollment"("studentId", "academicYearId", "status");
CREATE INDEX "StudentEnrollment_schoolId_classArmId_academicYearId_status_idx"
ON "StudentEnrollment"("schoolId", "classArmId", "academicYearId", "status");

CREATE TYPE "TeacherAssignmentStatus" AS ENUM ('ACTIVE', 'ENDED');

ALTER TABLE "TeacherAssignment"
ADD COLUMN "status" "TeacherAssignmentStatus" NOT NULL DEFAULT 'ACTIVE',
ADD COLUMN "endedAt" TIMESTAMP(3),
ADD COLUMN "endedByAuthId" UUID;

DROP INDEX "TeacherAssignment_teacherMembershipId_subjectOfferingId_key";
CREATE UNIQUE INDEX "TeacherAssignment_one_active_per_offering_key"
ON "TeacherAssignment"("teacherMembershipId", "subjectOfferingId")
WHERE "status" = 'ACTIVE'::"TeacherAssignmentStatus";
CREATE INDEX "TeacherAssignment_teacherMembershipId_subjectOfferingId_status_idx"
ON "TeacherAssignment"("teacherMembershipId", "subjectOfferingId", "status");
CREATE INDEX "TeacherAssignment_schoolId_teacherMembershipId_status_idx"
ON "TeacherAssignment"("schoolId", "teacherMembershipId", "status");
CREATE INDEX "TeacherAssignment_schoolId_subjectOfferingId_status_idx"
ON "TeacherAssignment"("schoolId", "subjectOfferingId", "status");

ALTER TABLE "GuardianRelationship"
ADD COLUMN "revokedAt" TIMESTAMP(3),
ADD COLUMN "revokedByAuthId" UUID,
ADD COLUMN "revocationReason" TEXT;

DROP INDEX "GuardianRelationship_guardianMembershipId_studentId_key";
CREATE UNIQUE INDEX "GuardianRelationship_one_open_link_key"
ON "GuardianRelationship"("guardianMembershipId", "studentId")
WHERE "status" IN ('PENDING', 'ACTIVE');
CREATE INDEX "GuardianRelationship_guardianMembershipId_studentId_status_idx"
ON "GuardianRelationship"("guardianMembershipId", "studentId", "status");

ALTER TABLE "TeacherSchoolAccessGrant"
ADD COLUMN "revocationReason" TEXT,
ADD COLUMN "includeClassRosters" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "TeacherSchoolAccessGrantClass" (
  "accessGrantId" UUID NOT NULL,
  "classArmId" UUID NOT NULL,
  CONSTRAINT "TeacherSchoolAccessGrantClass_pkey" PRIMARY KEY ("accessGrantId", "classArmId")
);
CREATE INDEX "TeacherSchoolAccessGrantClass_classArmId_idx"
ON "TeacherSchoolAccessGrantClass"("classArmId");

ALTER TABLE "TeacherSchoolAccessGrantClass"
ADD CONSTRAINT "TeacherSchoolAccessGrantClass_accessGrantId_fkey"
FOREIGN KEY ("accessGrantId") REFERENCES "TeacherSchoolAccessGrant"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TeacherSchoolAccessGrantClass"
ADD CONSTRAINT "TeacherSchoolAccessGrantClass_classArmId_fkey"
FOREIGN KEY ("classArmId") REFERENCES "ClassArm"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
