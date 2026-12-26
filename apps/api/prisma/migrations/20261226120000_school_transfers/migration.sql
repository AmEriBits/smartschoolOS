CREATE TYPE "SchoolTransferKind" AS ENUM ('STUDENT', 'TEACHER');
CREATE TYPE "SchoolTransferStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED', 'CANCELLED');

CREATE TABLE "SchoolTransfer" (
  "id" UUID NOT NULL,
  "organisationId" UUID NOT NULL,
  "sourceSchoolId" UUID NOT NULL,
  "targetSchoolId" UUID NOT NULL,
  "sourceStudentId" UUID,
  "sourceTeacherMembershipId" UUID,
  "targetClassArmId" UUID,
  "destinationPersonId" UUID,
  "kind" "SchoolTransferKind" NOT NULL,
  "status" "SchoolTransferStatus" NOT NULL DEFAULT 'PENDING',
  "reason" TEXT NOT NULL,
  "requestedByAuthId" UUID NOT NULL,
  "reviewedByAuthId" UUID,
  "reviewNote" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SchoolTransfer_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SchoolTransfer_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "SchoolTransfer_sourceSchoolId_fkey" FOREIGN KEY ("sourceSchoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "SchoolTransfer_targetSchoolId_fkey" FOREIGN KEY ("targetSchoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "SchoolTransfer_sourceStudentId_fkey" FOREIGN KEY ("sourceStudentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "SchoolTransfer_sourceTeacherMembershipId_fkey" FOREIGN KEY ("sourceTeacherMembershipId") REFERENCES "SchoolMembership"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "SchoolTransfer_targetClassArmId_fkey" FOREIGN KEY ("targetClassArmId") REFERENCES "ClassArm"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "SchoolTransfer_organisationId_status_createdAt_idx" ON "SchoolTransfer"("organisationId", "status", "createdAt");
CREATE INDEX "SchoolTransfer_targetSchoolId_status_idx" ON "SchoolTransfer"("targetSchoolId", "status");
CREATE INDEX "SchoolTransfer_sourceStudentId_status_idx" ON "SchoolTransfer"("sourceStudentId", "status");
CREATE INDEX "SchoolTransfer_sourceTeacherMembershipId_status_idx" ON "SchoolTransfer"("sourceTeacherMembershipId", "status");
