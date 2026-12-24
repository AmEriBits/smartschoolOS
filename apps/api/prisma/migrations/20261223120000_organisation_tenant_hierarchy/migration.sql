CREATE TYPE "OrganisationMembershipRole" AS ENUM ('ORGANISATION_ADMIN');
CREATE TYPE "OrganisationMembershipStatus" AS ENUM ('INVITE_PENDING', 'ACTIVE', 'SUSPENDED');

CREATE TABLE "Organisation" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "name" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Organisation_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Organisation_slug_key" ON "Organisation"("slug");

CREATE TABLE "OrganisationMembership" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organisationId" UUID NOT NULL,
  "authUserId" UUID,
  "email" TEXT NOT NULL,
  "role" "OrganisationMembershipRole" NOT NULL,
  "status" "OrganisationMembershipStatus" NOT NULL DEFAULT 'INVITE_PENDING',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "acceptedAt" TIMESTAMP(3),
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "OrganisationMembership_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "OrganisationMembership_organisationId_email_role_key"
  ON "OrganisationMembership"("organisationId", "email", "role");
CREATE UNIQUE INDEX "OrganisationMembership_organisationId_authUserId_role_key"
  ON "OrganisationMembership"("organisationId", "authUserId", "role");
CREATE INDEX "OrganisationMembership_authUserId_status_idx"
  ON "OrganisationMembership"("authUserId", "status");
ALTER TABLE "OrganisationMembership"
  ADD CONSTRAINT "OrganisationMembership_organisationId_fkey"
  FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "SchoolApplication"
  ADD COLUMN "organisationName" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "firstCampusName" TEXT NOT NULL DEFAULT 'Main Campus',
  ADD COLUMN "organisationId" UUID;
ALTER TABLE "School" ADD COLUMN "organisationId" UUID;

INSERT INTO "Organisation" ("name", "slug", "updatedAt")
SELECT "name", "slug" || '-organisation', CURRENT_TIMESTAMP
FROM "School";

UPDATE "School" AS school
SET "organisationId" = organisation."id"
FROM "Organisation" AS organisation
WHERE organisation."slug" = school."slug" || '-organisation';

UPDATE "SchoolApplication" AS application
SET "organisationName" = COALESCE(NULLIF(application."organisationName", ''), school."name"),
    "organisationId" = school."organisationId"
FROM "School" AS school
WHERE application."schoolId" = school."id";
UPDATE "SchoolApplication"
SET "organisationName" = "schoolName"
WHERE "organisationName" = '';

INSERT INTO "OrganisationMembership" (
  "organisationId", "authUserId", "email", "role", "status", "acceptedAt", "updatedAt"
)
SELECT school."organisationId", membership."authUserId", membership."email",
       'ORGANISATION_ADMIN'::"OrganisationMembershipRole",
       CASE WHEN membership."status" = 'ACTIVE'
            THEN 'ACTIVE'::"OrganisationMembershipStatus"
            ELSE 'INVITE_PENDING'::"OrganisationMembershipStatus" END,
       membership."acceptedAt", CURRENT_TIMESTAMP
FROM "SchoolMembership" AS membership
JOIN "School" AS school ON school."id" = membership."schoolId"
WHERE membership."role" = 'SCHOOL_ADMIN'
ON CONFLICT DO NOTHING;

INSERT INTO "OrganisationMembership" (
  "organisationId", "authUserId", "email", "role", "status", "acceptedAt", "updatedAt"
)
SELECT application."organisationId", application."applicantAuthId", application."contactEmail",
       'ORGANISATION_ADMIN'::"OrganisationMembershipRole",
       'ACTIVE'::"OrganisationMembershipStatus", CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "SchoolApplication" AS application
WHERE application."status" = 'APPROVED' AND application."organisationId" IS NOT NULL
ON CONFLICT DO NOTHING;

INSERT INTO "Campus" ("schoolId", "name", "address", "isMainSite", "updatedAt")
SELECT school."id", 'Main Campus', school."location", TRUE, CURRENT_TIMESTAMP
FROM "School" AS school
WHERE NOT EXISTS (SELECT 1 FROM "Campus" AS campus WHERE campus."schoolId" = school."id");

UPDATE "SchoolApplication"
SET "firstCampusName" = 'Main Campus'
WHERE "firstCampusName" = '';
ALTER TABLE "SchoolApplication"
  ALTER COLUMN "organisationName" DROP DEFAULT,
  ALTER COLUMN "firstCampusName" DROP DEFAULT;

ALTER TABLE "School" ALTER COLUMN "organisationId" SET NOT NULL;
CREATE UNIQUE INDEX "School_organisationId_name_key" ON "School"("organisationId", "name");
ALTER TABLE "School"
  ADD CONSTRAINT "School_organisationId_fkey"
  FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SchoolApplication"
  ADD CONSTRAINT "SchoolApplication_organisationId_key" UNIQUE ("organisationId"),
  ADD CONSTRAINT "SchoolApplication_organisationId_fkey"
  FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TYPE "RoleScope" AS ENUM ('PLATFORM', 'ORGANISATION', 'SCHOOL', 'CAMPUS');
CREATE TYPE "InvitationStatus" AS ENUM ('PENDING', 'SENDING', 'SENT', 'ACCEPTED', 'FAILED', 'EXPIRED', 'REVOKED');

CREATE TABLE "Profile" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(), "authUserId" UUID NOT NULL,
  "email" TEXT NOT NULL, "displayName" TEXT, "firstName" TEXT, "lastName" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Profile_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Profile_authUserId_key" ON "Profile"("authUserId");
CREATE UNIQUE INDEX "Profile_email_key" ON "Profile"("email");

CREATE TABLE "Role" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(), "code" TEXT NOT NULL, "name" TEXT NOT NULL,
  "scope" "RoleScope" NOT NULL, "system" BOOLEAN NOT NULL DEFAULT TRUE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Role_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Role_code_key" ON "Role"("code");
CREATE TABLE "Permission" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(), "code" TEXT NOT NULL, "description" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Permission_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Permission_code_key" ON "Permission"("code");
CREATE TABLE "RolePermission" (
  "roleId" UUID NOT NULL, "permissionId" UUID NOT NULL,
  CONSTRAINT "RolePermission_pkey" PRIMARY KEY ("roleId", "permissionId")
);
CREATE INDEX "RolePermission_permissionId_idx" ON "RolePermission"("permissionId");

CREATE TABLE "MembershipRole" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(), "organisationMembershipId" UUID,
  "schoolMembershipId" UUID, "roleId" UUID NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MembershipRole_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "MembershipRole_exactly_one_membership_check"
    CHECK (("organisationMembershipId" IS NULL) <> ("schoolMembershipId" IS NULL))
);
CREATE UNIQUE INDEX "MembershipRole_organisationMembershipId_roleId_key" ON "MembershipRole"("organisationMembershipId", "roleId");
CREATE UNIQUE INDEX "MembershipRole_schoolMembershipId_roleId_key" ON "MembershipRole"("schoolMembershipId", "roleId");
CREATE INDEX "MembershipRole_roleId_idx" ON "MembershipRole"("roleId");

CREATE TABLE "Invitation" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(), "schoolMembershipId" UUID,
  "organisationMembershipId" UUID, "email" TEXT NOT NULL,
  "status" "InvitationStatus" NOT NULL DEFAULT 'PENDING', "providerUserId" UUID,
  "expiresAt" TIMESTAMP(3) NOT NULL, "sentAt" TIMESTAMP(3), "acceptedAt" TIMESTAMP(3),
  "lastError" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Invitation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Invitation_exactly_one_membership_check"
    CHECK (("schoolMembershipId" IS NULL) <> ("organisationMembershipId" IS NULL))
);
CREATE INDEX "Invitation_schoolMembershipId_status_createdAt_idx" ON "Invitation"("schoolMembershipId", "status", "createdAt");
CREATE INDEX "Invitation_organisationMembershipId_status_createdAt_idx" ON "Invitation"("organisationMembershipId", "status", "createdAt");
CREATE INDEX "Invitation_email_status_idx" ON "Invitation"("email", "status");

ALTER TABLE "OrganisationMembership" ADD COLUMN "profileId" UUID;
ALTER TABLE "SchoolMembership" ADD COLUMN "profileId" UUID;
CREATE INDEX "OrganisationMembership_profileId_status_idx" ON "OrganisationMembership"("profileId", "status");
CREATE INDEX "SchoolMembership_profileId_status_idx" ON "SchoolMembership"("profileId", "status");
INSERT INTO "Profile" ("authUserId", "email", "createdAt", "updatedAt")
SELECT DISTINCT ON (candidate."authUserId") candidate."authUserId", lower(candidate."email"), CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM (
  SELECT "authUserId", "email", "createdAt" FROM "OrganisationMembership" WHERE "authUserId" IS NOT NULL
  UNION ALL
  SELECT "authUserId", "email", "createdAt" FROM "SchoolMembership" WHERE "authUserId" IS NOT NULL
  UNION ALL
  SELECT "applicantAuthId", "contactEmail", "createdAt" FROM "SchoolApplication"
) AS candidate
ORDER BY candidate."authUserId", candidate."createdAt"
ON CONFLICT ("authUserId") DO NOTHING;
UPDATE "OrganisationMembership" AS membership SET "profileId" = profile."id"
FROM "Profile" AS profile WHERE profile."authUserId" = membership."authUserId";
UPDATE "SchoolMembership" AS membership SET "profileId" = profile."id"
FROM "Profile" AS profile WHERE profile."authUserId" = membership."authUserId";

CREATE TABLE "TeacherProfile" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(), "schoolId" UUID NOT NULL,
  "schoolMembershipId" UUID NOT NULL, "staffCode" TEXT, "jobTitle" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "TeacherProfile_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "TeacherProfile_schoolMembershipId_key" ON "TeacherProfile"("schoolMembershipId");
CREATE UNIQUE INDEX "TeacherProfile_schoolId_staffCode_key" ON "TeacherProfile"("schoolId", "staffCode");
CREATE INDEX "TeacherProfile_schoolId_idx" ON "TeacherProfile"("schoolId");
INSERT INTO "TeacherProfile" ("schoolId", "schoolMembershipId", "updatedAt")
SELECT "schoolId", "id", CURRENT_TIMESTAMP FROM "SchoolMembership" WHERE "role" = 'TEACHER';

CREATE TABLE "StudentProfile" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(), "studentId" UUID NOT NULL, "profileId" UUID,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "StudentProfile_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "StudentProfile_studentId_key" ON "StudentProfile"("studentId");
CREATE INDEX "StudentProfile_profileId_idx" ON "StudentProfile"("profileId");
INSERT INTO "StudentProfile" ("studentId", "profileId", "updatedAt")
SELECT student."id", membership."profileId", CURRENT_TIMESTAMP FROM "Student" AS student
LEFT JOIN "SchoolMembership" AS membership ON membership."studentId" = student."id";

CREATE TABLE "GuardianRelationship" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(), "schoolId" UUID NOT NULL,
  "guardianMembershipId" UUID NOT NULL, "studentId" UUID NOT NULL, "relationship" TEXT NOT NULL,
  "permissions" JSONB NOT NULL DEFAULT '{}', "status" TEXT NOT NULL DEFAULT 'PENDING',
  "profileId" UUID,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "GuardianRelationship_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "GuardianRelationship_guardianMembershipId_studentId_key" ON "GuardianRelationship"("guardianMembershipId", "studentId");
CREATE INDEX "GuardianRelationship_schoolId_studentId_idx" ON "GuardianRelationship"("schoolId", "studentId");
CREATE INDEX "GuardianRelationship_guardianMembershipId_status_idx" ON "GuardianRelationship"("guardianMembershipId", "status");

ALTER TABLE "OrganisationMembership" ADD CONSTRAINT "OrganisationMembership_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "Profile"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "SchoolMembership" ADD CONSTRAINT "SchoolMembership_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "Profile"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "RolePermission" ADD CONSTRAINT "RolePermission_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "Role"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RolePermission" ADD CONSTRAINT "RolePermission_permissionId_fkey" FOREIGN KEY ("permissionId") REFERENCES "Permission"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MembershipRole" ADD CONSTRAINT "MembershipRole_organisationMembershipId_fkey" FOREIGN KEY ("organisationMembershipId") REFERENCES "OrganisationMembership"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MembershipRole" ADD CONSTRAINT "MembershipRole_schoolMembershipId_fkey" FOREIGN KEY ("schoolMembershipId") REFERENCES "SchoolMembership"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "MembershipRole" ADD CONSTRAINT "MembershipRole_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "Role"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_schoolMembershipId_fkey" FOREIGN KEY ("schoolMembershipId") REFERENCES "SchoolMembership"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Invitation" ADD CONSTRAINT "Invitation_organisationMembershipId_fkey" FOREIGN KEY ("organisationMembershipId") REFERENCES "OrganisationMembership"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TeacherProfile" ADD CONSTRAINT "TeacherProfile_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TeacherProfile" ADD CONSTRAINT "TeacherProfile_schoolMembershipId_fkey" FOREIGN KEY ("schoolMembershipId") REFERENCES "SchoolMembership"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StudentProfile" ADD CONSTRAINT "StudentProfile_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StudentProfile" ADD CONSTRAINT "StudentProfile_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "Profile"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "GuardianRelationship" ADD CONSTRAINT "GuardianRelationship_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GuardianRelationship" ADD CONSTRAINT "GuardianRelationship_guardianMembershipId_fkey" FOREIGN KEY ("guardianMembershipId") REFERENCES "SchoolMembership"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GuardianRelationship" ADD CONSTRAINT "GuardianRelationship_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GuardianRelationship" ADD CONSTRAINT "GuardianRelationship_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "Profile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "Student" DROP CONSTRAINT IF EXISTS "Student_loginId_key";
CREATE UNIQUE INDEX "Student_schoolId_loginId_key" ON "Student"("schoolId", "loginId");

INSERT INTO "Role" ("code", "name", "scope", "updatedAt") VALUES
  ('ORGANISATION_ADMIN', 'Organisation administrator', 'ORGANISATION', CURRENT_TIMESTAMP),
  ('SCHOOL_ADMIN', 'School administrator', 'SCHOOL', CURRENT_TIMESTAMP),
  ('TEACHER', 'Teacher', 'SCHOOL', CURRENT_TIMESTAMP),
  ('STUDENT', 'Student', 'SCHOOL', CURRENT_TIMESTAMP),
  ('PARENT', 'Parent or guardian', 'SCHOOL', CURRENT_TIMESTAMP),
  ('PLATFORM_OPERATOR', 'Platform operator', 'PLATFORM', CURRENT_TIMESTAMP);
INSERT INTO "Permission" ("code", "description") VALUES
  ('platform.application.review', 'Review and decide school applications'),
  ('organisation.read', 'Read organisation and school summary data'),
  ('organisation.manage', 'Manage organisation settings and memberships'),
  ('school.create', 'Create a school and initial campus under an organisation'),
  ('school.read', 'Read school information'),
  ('school.manage', 'Manage school settings and campuses'),
  ('school.people.manage', 'Manage school staff, students, and guardians'),
  ('school.academics.manage', 'Manage academic structure and assignments'),
  ('teaching.workspace.access', 'Access assigned teaching workspace'),
  ('student.learning.access', 'Access own student learning workspace'),
  ('guardian.relationship.manage', 'Manage verified guardian-to-student relationships'),
  ('guardian.child.read', 'Read linked student records within granted permissions');
INSERT INTO "RolePermission" ("roleId", "permissionId")
SELECT role."id", permission."id" FROM "Role" AS role CROSS JOIN "Permission" AS permission
WHERE (role."code" = 'PLATFORM_OPERATOR' AND permission."code" = 'platform.application.review')
   OR (role."code" = 'ORGANISATION_ADMIN' AND permission."code" IN ('organisation.read', 'organisation.manage', 'school.create', 'school.read', 'school.manage'))
   OR (role."code" = 'SCHOOL_ADMIN' AND permission."code" IN ('school.read', 'school.manage', 'school.people.manage', 'school.academics.manage', 'guardian.relationship.manage'))
   OR (role."code" = 'TEACHER' AND permission."code" IN ('school.read', 'teaching.workspace.access'))
   OR (role."code" = 'STUDENT' AND permission."code" IN ('school.read', 'student.learning.access'))
   OR (role."code" = 'PARENT' AND permission."code" IN ('school.read', 'guardian.child.read'));
INSERT INTO "MembershipRole" ("organisationMembershipId", "roleId")
SELECT membership."id", role."id" FROM "OrganisationMembership" AS membership
JOIN "Role" AS role ON role."code" = membership."role"::text;
INSERT INTO "MembershipRole" ("schoolMembershipId", "roleId")
SELECT membership."id", role."id" FROM "SchoolMembership" AS membership
JOIN "Role" AS role ON role."code" = membership."role"::text;

INSERT INTO "Invitation" ("schoolMembershipId", "email", "status", "providerUserId", "expiresAt", "sentAt", "updatedAt")
SELECT membership."id", membership."email",
       CASE WHEN membership."status" = 'INVITED' THEN 'SENT'::"InvitationStatus"
            WHEN membership."status" = 'INVITE_FAILED' THEN 'FAILED'::"InvitationStatus"
            ELSE 'PENDING'::"InvitationStatus" END,
       membership."authUserId", CURRENT_TIMESTAMP + INTERVAL '7 days',
       CASE WHEN membership."status" = 'INVITED' THEN membership."updatedAt" ELSE NULL END,
       CURRENT_TIMESTAMP
FROM "SchoolMembership" AS membership
WHERE membership."status" IN ('INVITE_FAILED', 'INVITED');
