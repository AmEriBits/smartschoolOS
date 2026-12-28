CREATE TYPE "CurriculumStatus" AS ENUM ('DRAFT', 'PUBLISHED');
CREATE TYPE "CoverageStatus" AS ENUM ('NOT_STARTED', 'IN_PROGRESS', 'COVERED');
CREATE TABLE "CurriculumPlan" (
  "id" UUID NOT NULL, "schoolId" UUID NOT NULL, "gradeId" UUID NOT NULL, "subjectId" UUID NOT NULL,
  "termId" UUID NOT NULL, "title" TEXT NOT NULL, "overview" TEXT NOT NULL DEFAULT '',
  "status" "CurriculumStatus" NOT NULL DEFAULT 'DRAFT', "revision" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CurriculumPlan_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "CurriculumTopic" (
  "id" UUID NOT NULL, "planId" UUID NOT NULL, "title" TEXT NOT NULL, "objectives" TEXT NOT NULL DEFAULT '',
  "sequence" INTEGER NOT NULL, CONSTRAINT "CurriculumTopic_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "CurriculumCoverage" (
  "id" UUID NOT NULL, "topicId" UUID NOT NULL, "offeringId" UUID NOT NULL,
  "status" "CoverageStatus" NOT NULL DEFAULT 'NOT_STARTED', "notes" TEXT NOT NULL DEFAULT '',
  "updatedByAuthId" UUID NOT NULL, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "CurriculumCoverage_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CurriculumPlan_schoolId_gradeId_subjectId_termId_key" ON "CurriculumPlan"("schoolId","gradeId","subjectId","termId");
CREATE UNIQUE INDEX "CurriculumTopic_planId_sequence_key" ON "CurriculumTopic"("planId","sequence");
CREATE UNIQUE INDEX "CurriculumCoverage_topicId_offeringId_key" ON "CurriculumCoverage"("topicId","offeringId");
CREATE INDEX "CurriculumCoverage_offeringId_idx" ON "CurriculumCoverage"("offeringId");
ALTER TABLE "CurriculumPlan" ADD CONSTRAINT "CurriculumPlan_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CurriculumPlan" ADD CONSTRAINT "CurriculumPlan_gradeId_fkey" FOREIGN KEY ("gradeId") REFERENCES "Grade"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CurriculumPlan" ADD CONSTRAINT "CurriculumPlan_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CurriculumPlan" ADD CONSTRAINT "CurriculumPlan_termId_fkey" FOREIGN KEY ("termId") REFERENCES "Term"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CurriculumTopic" ADD CONSTRAINT "CurriculumTopic_planId_fkey" FOREIGN KEY ("planId") REFERENCES "CurriculumPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CurriculumCoverage" ADD CONSTRAINT "CurriculumCoverage_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "CurriculumTopic"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CurriculumCoverage" ADD CONSTRAINT "CurriculumCoverage_offeringId_fkey" FOREIGN KEY ("offeringId") REFERENCES "SubjectOffering"("id") ON DELETE CASCADE ON UPDATE CASCADE;
