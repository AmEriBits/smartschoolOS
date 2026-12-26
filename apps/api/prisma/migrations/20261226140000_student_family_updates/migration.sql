CREATE TABLE "StudentFamilyUpdate" (
  "id" UUID NOT NULL, "studentId" UUID NOT NULL, "schoolId" UUID NOT NULL,
  "kind" TEXT NOT NULL, "title" TEXT NOT NULL, "message" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StudentFamilyUpdate_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "StudentFamilyUpdate_studentId_schoolId_createdAt_idx" ON "StudentFamilyUpdate"("studentId","schoolId","createdAt");
ALTER TABLE "StudentFamilyUpdate" ADD CONSTRAINT "StudentFamilyUpdate_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
