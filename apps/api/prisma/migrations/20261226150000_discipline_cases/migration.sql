CREATE TYPE "StudentDisciplineKind" AS ENUM ('SUSPENSION','WARNING','EXPULSION','WITHDRAWAL');
CREATE TYPE "DisciplineAppealStatus" AS ENUM ('PENDING','UPHELD','OVERTURNED');
ALTER TABLE "StudentDiscipline"
 ADD COLUMN "kind" "StudentDisciplineKind" NOT NULL DEFAULT 'SUSPENSION',
 ADD COLUMN "category" TEXT, ADD COLUMN "incidentAt" TIMESTAMP(3), ADD COLUMN "endsAt" TIMESTAMP(3),
 ADD COLUMN "reviewDueAt" TIMESTAMP(3), ADD COLUMN "reviewedAt" TIMESTAMP(3),
 ADD COLUMN "reviewedByAuthId" UUID, ADD COLUMN "reviewOutcome" TEXT, ADD COLUMN "reviewNotes" TEXT,
 ADD COLUMN "endedEnrollmentIds" UUID[] NOT NULL DEFAULT ARRAY[]::UUID[], ADD COLUMN "suspendedMembershipId" UUID, ADD COLUMN "previousMembershipStatus" "SchoolMembershipStatus";
DROP INDEX "StudentDiscipline_one_active";
CREATE UNIQUE INDEX "StudentDiscipline_one_active" ON "StudentDiscipline"("studentId") WHERE "reinstatedAt" IS NULL AND "kind" = 'SUSPENSION';
CREATE TABLE "DisciplineAppeal" (
 "id" UUID NOT NULL, "disciplineId" UUID NOT NULL, "guardianAuthId" UUID NOT NULL,
 "statement" TEXT NOT NULL, "status" "DisciplineAppealStatus" NOT NULL DEFAULT 'PENDING',
 "decisionNote" TEXT, "decidedByAuthId" UUID, "decidedAt" TIMESTAMP(3),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "DisciplineAppeal_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "DisciplineAppeal_disciplineId_guardianAuthId_key" ON "DisciplineAppeal"("disciplineId","guardianAuthId");
CREATE INDEX "DisciplineAppeal_disciplineId_status_idx" ON "DisciplineAppeal"("disciplineId","status");
ALTER TABLE "DisciplineAppeal" ADD CONSTRAINT "DisciplineAppeal_disciplineId_fkey" FOREIGN KEY ("disciplineId") REFERENCES "StudentDiscipline"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "StudentFamilyUpdate" ADD COLUMN "disciplineId" UUID;
CREATE INDEX "StudentFamilyUpdate_disciplineId_idx" ON "StudentFamilyUpdate"("disciplineId");
