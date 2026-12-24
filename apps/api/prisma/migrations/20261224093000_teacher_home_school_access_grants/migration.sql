CREATE UNIQUE INDEX "SchoolMembership_one_home_teacher_email_key"
ON "SchoolMembership"(LOWER("email"))
WHERE "role" = 'TEACHER'::"SchoolMembershipRole"
  AND "status" <> 'SUSPENDED'::"SchoolMembershipStatus";

CREATE UNIQUE INDEX "SchoolMembership_one_home_teacher_auth_user_key"
ON "SchoolMembership"("authUserId")
WHERE "role" = 'TEACHER'::"SchoolMembershipRole"
  AND "authUserId" IS NOT NULL
  AND "status" <> 'SUSPENDED'::"SchoolMembershipStatus";

CREATE TABLE "TeacherSchoolAccessGrant" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "teacherMembershipId" UUID NOT NULL,
  "targetSchoolId" UUID NOT NULL,
  "grantedByAuthId" UUID NOT NULL,
  "reason" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "revokedAt" TIMESTAMP(3),
  "revokedByAuthId" UUID,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "TeacherSchoolAccessGrant_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "TeacherSchoolAccessGrant_teacherMembershipId_targetSchoolId_key"
ON "TeacherSchoolAccessGrant"("teacherMembershipId", "targetSchoolId");
CREATE INDEX "TeacherSchoolAccessGrant_targetSchoolId_revokedAt_expiresAt_idx"
ON "TeacherSchoolAccessGrant"("targetSchoolId", "revokedAt", "expiresAt");
CREATE INDEX "TeacherSchoolAccessGrant_teacherMembershipId_revokedAt_expiresAt_idx"
ON "TeacherSchoolAccessGrant"("teacherMembershipId", "revokedAt", "expiresAt");

CREATE TABLE "TeacherSchoolAccessGrantCampus" (
  "accessGrantId" UUID NOT NULL,
  "campusId" UUID NOT NULL,
  CONSTRAINT "TeacherSchoolAccessGrantCampus_pkey" PRIMARY KEY ("accessGrantId", "campusId")
);
CREATE INDEX "TeacherSchoolAccessGrantCampus_campusId_idx"
ON "TeacherSchoolAccessGrantCampus"("campusId");

ALTER TABLE "TeacherSchoolAccessGrant"
ADD CONSTRAINT "TeacherSchoolAccessGrant_teacherMembershipId_fkey"
FOREIGN KEY ("teacherMembershipId") REFERENCES "SchoolMembership"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TeacherSchoolAccessGrant"
ADD CONSTRAINT "TeacherSchoolAccessGrant_targetSchoolId_fkey"
FOREIGN KEY ("targetSchoolId") REFERENCES "School"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TeacherSchoolAccessGrantCampus"
ADD CONSTRAINT "TeacherSchoolAccessGrantCampus_accessGrantId_fkey"
FOREIGN KEY ("accessGrantId") REFERENCES "TeacherSchoolAccessGrant"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TeacherSchoolAccessGrantCampus"
ADD CONSTRAINT "TeacherSchoolAccessGrantCampus_campusId_fkey"
FOREIGN KEY ("campusId") REFERENCES "Campus"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
