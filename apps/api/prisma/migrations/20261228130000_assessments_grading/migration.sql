CREATE TYPE "AssessmentKind" AS ENUM ('ASSIGNMENT', 'QUIZ', 'TEST', 'EXAM');
CREATE TYPE "AssessmentStatus" AS ENUM ('DRAFT', 'PUBLISHED');

CREATE TABLE "Assessment" (
  "id" UUID NOT NULL,
  "schoolId" UUID NOT NULL,
  "teacherMembershipId" UUID NOT NULL,
  "teacherAssignmentId" UUID NOT NULL,
  "subjectOfferingId" UUID NOT NULL,
  "kind" "AssessmentKind" NOT NULL DEFAULT 'ASSIGNMENT',
  "status" "AssessmentStatus" NOT NULL DEFAULT 'DRAFT',
  "title" TEXT NOT NULL,
  "instructions" TEXT NOT NULL,
  "maxScore" INTEGER NOT NULL,
  "dueAt" TIMESTAMP(3),
  "publishedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Assessment_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Assessment_schoolId_status_createdAt_idx" ON "Assessment"("schoolId", "status", "createdAt");
CREATE INDEX "Assessment_teacherAssignmentId_createdAt_idx" ON "Assessment"("teacherAssignmentId", "createdAt");
CREATE INDEX "Assessment_subjectOfferingId_status_idx" ON "Assessment"("subjectOfferingId", "status");
ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_teacherMembershipId_fkey" FOREIGN KEY ("teacherMembershipId") REFERENCES "SchoolMembership"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_teacherAssignmentId_fkey" FOREIGN KEY ("teacherAssignmentId") REFERENCES "TeacherAssignment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Assessment" ADD CONSTRAINT "Assessment_subjectOfferingId_fkey" FOREIGN KEY ("subjectOfferingId") REFERENCES "SubjectOffering"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "AssessmentResult" (
  "id" UUID NOT NULL,
  "schoolId" UUID NOT NULL,
  "assessmentId" UUID NOT NULL,
  "studentId" UUID NOT NULL,
  "response" TEXT,
  "submittedAt" TIMESTAMP(3),
  "score" INTEGER,
  "gradeLabel" TEXT,
  "feedback" TEXT,
  "markedAt" TIMESTAMP(3),
  "markedByAuthId" UUID,
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AssessmentResult_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AssessmentResult_assessmentId_studentId_key" ON "AssessmentResult"("assessmentId", "studentId");
CREATE INDEX "AssessmentResult_schoolId_studentId_updatedAt_idx" ON "AssessmentResult"("schoolId", "studentId", "updatedAt");
CREATE INDEX "AssessmentResult_assessmentId_submittedAt_idx" ON "AssessmentResult"("assessmentId", "submittedAt");
ALTER TABLE "AssessmentResult" ADD CONSTRAINT "AssessmentResult_assessmentId_fkey" FOREIGN KEY ("assessmentId") REFERENCES "Assessment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AssessmentResult" ADD CONSTRAINT "AssessmentResult_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AssessmentResult" ADD CONSTRAINT "AssessmentResult_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "GradingBand" (
  "id" UUID NOT NULL,
  "schoolId" UUID NOT NULL,
  "label" TEXT NOT NULL,
  "minPercent" INTEGER NOT NULL,
  "maxPercent" INTEGER NOT NULL,
  "displayOrder" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "GradingBand_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "GradingBand_schoolId_label_key" ON "GradingBand"("schoolId", "label");
CREATE UNIQUE INDEX "GradingBand_schoolId_displayOrder_key" ON "GradingBand"("schoolId", "displayOrder");
CREATE INDEX "GradingBand_schoolId_minPercent_maxPercent_idx" ON "GradingBand"("schoolId", "minPercent", "maxPercent");
ALTER TABLE "GradingBand" ADD CONSTRAINT "GradingBand_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
