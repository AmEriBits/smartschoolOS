CREATE TABLE "StudentDiscipline" (
  "id" UUID NOT NULL,
  "schoolId" UUID NOT NULL,
  "studentId" UUID NOT NULL,
  "reason" TEXT NOT NULL,
  "notice" TEXT NOT NULL,
  "suspendedByAuthId" UUID NOT NULL,
  "suspendedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reinstatedAt" TIMESTAMP(3),
  "reinstatedByAuthId" UUID,
  "reinstatementReason" TEXT,
  CONSTRAINT "StudentDiscipline_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "StudentDiscipline_schoolId_studentId_reinstatedAt_idx" ON "StudentDiscipline"("schoolId","studentId","reinstatedAt");
CREATE UNIQUE INDEX "StudentDiscipline_one_active" ON "StudentDiscipline"("studentId") WHERE "reinstatedAt" IS NULL;
ALTER TABLE "StudentDiscipline" ADD CONSTRAINT "StudentDiscipline_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StudentDiscipline" ADD CONSTRAINT "StudentDiscipline_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
