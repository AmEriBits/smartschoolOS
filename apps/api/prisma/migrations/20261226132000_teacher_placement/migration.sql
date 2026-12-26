CREATE TABLE "TeacherPlacement" (
  "id" UUID NOT NULL, "schoolId" UUID NOT NULL, "teacherMembershipId" UUID NOT NULL,
  "subjectOfferingId" UUID NOT NULL, "startsAt" TIMESTAMP(3) NOT NULL, "endsAt" TIMESTAMP(3) NOT NULL,
  "reason" TEXT NOT NULL, "createdByAuthId" UUID NOT NULL, "cancelledAt" TIMESTAMP(3),
  "cancelledByAuthId" UUID, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TeacherPlacement_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "TeacherPlacement_schoolId_teacherMembershipId_startsAt_endsAt_idx" ON "TeacherPlacement"("schoolId","teacherMembershipId","startsAt","endsAt");
ALTER TABLE "TeacherPlacement" ADD CONSTRAINT "TeacherPlacement_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TeacherAssignment" ADD COLUMN "placementId" UUID;
CREATE UNIQUE INDEX "TeacherAssignment_placementId_key" ON "TeacherAssignment"("placementId");
ALTER TABLE "TeacherAssignment" ADD CONSTRAINT "TeacherAssignment_placementId_fkey" FOREIGN KEY ("placementId") REFERENCES "TeacherPlacement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
