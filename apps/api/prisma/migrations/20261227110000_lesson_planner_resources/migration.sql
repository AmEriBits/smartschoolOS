CREATE TYPE "LessonPlanStatus" AS ENUM ('DRAFT', 'READY', 'COMPLETED');
CREATE TYPE "ResourceStatus" AS ENUM ('PENDING', 'AVAILABLE');
CREATE TABLE "LessonPlan" (
  "id" UUID NOT NULL, "schoolId" UUID NOT NULL, "assignmentId" UUID NOT NULL, "topicId" UUID,
  "title" TEXT NOT NULL, "objectives" TEXT NOT NULL DEFAULT '', "teacherNotes" TEXT NOT NULL DEFAULT '',
  "studentSummary" TEXT NOT NULL DEFAULT '', "lessonDate" DATE, "durationMinutes" INTEGER NOT NULL DEFAULT 45,
  "status" "LessonPlanStatus" NOT NULL DEFAULT 'DRAFT', "sharedAt" TIMESTAMP(3), "revision" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "LessonPlan_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "TeachingResource" (
  "id" UUID NOT NULL, "schoolId" UUID NOT NULL, "ownerId" UUID NOT NULL, "name" TEXT NOT NULL,
  "description" TEXT NOT NULL DEFAULT '', "objectPath" TEXT NOT NULL, "contentType" TEXT NOT NULL,
  "sizeBytes" INTEGER NOT NULL, "status" "ResourceStatus" NOT NULL DEFAULT 'PENDING',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "TeachingResource_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "LessonResource" (
  "lessonId" UUID NOT NULL, "resourceId" UUID NOT NULL,
  CONSTRAINT "LessonResource_pkey" PRIMARY KEY ("lessonId", "resourceId")
);
CREATE INDEX "LessonPlan_schoolId_assignmentId_lessonDate_idx" ON "LessonPlan"("schoolId","assignmentId","lessonDate");
CREATE UNIQUE INDEX "TeachingResource_objectPath_key" ON "TeachingResource"("objectPath");
CREATE INDEX "TeachingResource_schoolId_ownerId_status_idx" ON "TeachingResource"("schoolId","ownerId","status");
ALTER TABLE "LessonPlan" ADD CONSTRAINT "LessonPlan_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LessonPlan" ADD CONSTRAINT "LessonPlan_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "TeacherAssignment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LessonPlan" ADD CONSTRAINT "LessonPlan_topicId_fkey" FOREIGN KEY ("topicId") REFERENCES "CurriculumTopic"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TeachingResource" ADD CONSTRAINT "TeachingResource_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LessonResource" ADD CONSTRAINT "LessonResource_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "LessonPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LessonResource" ADD CONSTRAINT "LessonResource_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "TeachingResource"("id") ON DELETE CASCADE ON UPDATE CASCADE;
