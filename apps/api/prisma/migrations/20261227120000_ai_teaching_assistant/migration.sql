CREATE TABLE "AiTeachingUsage" (
  "id" UUID NOT NULL, "schoolId" UUID NOT NULL, "membershipId" UUID NOT NULL, "day" DATE NOT NULL,
  "requests" INTEGER NOT NULL DEFAULT 0, "inputTokens" INTEGER NOT NULL DEFAULT 0, "outputTokens" INTEGER NOT NULL DEFAULT 0,
  "updatedAt" TIMESTAMP(3) NOT NULL, CONSTRAINT "AiTeachingUsage_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "AiTeachingUsage_schoolId_membershipId_day_key" ON "AiTeachingUsage"("schoolId","membershipId","day");

ALTER TABLE "TeacherClasswork" ADD COLUMN "teacherGuide" TEXT;
