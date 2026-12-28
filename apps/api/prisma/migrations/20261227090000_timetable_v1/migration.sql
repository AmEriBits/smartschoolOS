CREATE TABLE "TimetablePlan" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "termId" UUID NOT NULL,
    "draft" JSONB NOT NULL DEFAULT '{}',
    "published" JSONB,
    "revision" INTEGER NOT NULL DEFAULT 0,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "TimetablePlan_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "TimetablePlan_schoolId_termId_key" ON "TimetablePlan"("schoolId", "termId");
ALTER TABLE "TimetablePlan" ADD CONSTRAINT "TimetablePlan_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TimetablePlan" ADD CONSTRAINT "TimetablePlan_termId_fkey" FOREIGN KEY ("termId") REFERENCES "Term"("id") ON DELETE CASCADE ON UPDATE CASCADE;
