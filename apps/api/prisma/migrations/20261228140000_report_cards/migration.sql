CREATE TYPE "ReportCardStatus" AS ENUM ('DRAFT', 'PUBLISHED');

CREATE TABLE "ReportCard" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "classArmId" UUID NOT NULL,
    "termId" UUID NOT NULL,
    "status" "ReportCardStatus" NOT NULL DEFAULT 'DRAFT',
    "attendancePresent" INTEGER NOT NULL DEFAULT 0,
    "attendanceAbsent" INTEGER NOT NULL DEFAULT 0,
    "attendanceLate" INTEGER NOT NULL DEFAULT 0,
    "attendanceExcused" INTEGER NOT NULL DEFAULT 0,
    "attendanceTotal" INTEGER NOT NULL DEFAULT 0,
    "teacherComment" TEXT,
    "principalComment" TEXT,
    "generatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "publishedAt" TIMESTAMP(3),
    "publishedByAuthId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ReportCard_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ReportCardSubject" (
    "id" UUID NOT NULL,
    "reportCardId" UUID NOT NULL,
    "subjectOfferingId" UUID NOT NULL,
    "assessmentCount" INTEGER NOT NULL DEFAULT 0,
    "scorePercent" INTEGER,
    "gradeLabel" TEXT,
    "teacherComment" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ReportCardSubject_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ReportCard_schoolId_studentId_termId_key" ON "ReportCard"("schoolId", "studentId", "termId");
CREATE INDEX "ReportCard_schoolId_classArmId_termId_status_idx" ON "ReportCard"("schoolId", "classArmId", "termId", "status");
CREATE INDEX "ReportCard_studentId_status_termId_idx" ON "ReportCard"("studentId", "status", "termId");
CREATE UNIQUE INDEX "ReportCardSubject_reportCardId_subjectOfferingId_key" ON "ReportCardSubject"("reportCardId", "subjectOfferingId");
CREATE INDEX "ReportCardSubject_subjectOfferingId_idx" ON "ReportCardSubject"("subjectOfferingId");

ALTER TABLE "ReportCard" ADD CONSTRAINT "ReportCard_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReportCard" ADD CONSTRAINT "ReportCard_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReportCard" ADD CONSTRAINT "ReportCard_classArmId_fkey" FOREIGN KEY ("classArmId") REFERENCES "ClassArm"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReportCard" ADD CONSTRAINT "ReportCard_termId_fkey" FOREIGN KEY ("termId") REFERENCES "Term"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReportCardSubject" ADD CONSTRAINT "ReportCardSubject_reportCardId_fkey" FOREIGN KEY ("reportCardId") REFERENCES "ReportCard"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ReportCardSubject" ADD CONSTRAINT "ReportCardSubject_subjectOfferingId_fkey" FOREIGN KEY ("subjectOfferingId") REFERENCES "SubjectOffering"("id") ON DELETE CASCADE ON UPDATE CASCADE;
