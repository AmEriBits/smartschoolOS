-- CreateEnum
CREATE TYPE "ExternalTransferStatus" AS ENUM ('PENDING', 'ACCEPTED', 'COMPLETED', 'CANCELLED');

-- CreateTable
CREATE TABLE "ExternalStudentTransfer" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "studentId" UUID NOT NULL,
    "destinationSchoolId" UUID NOT NULL,
    "targetClassArmId" UUID,
    "destinationStudentId" UUID,
    "acceptedAt" TIMESTAMP(3),
    "acceptedByAuthId" UUID,
    "destinationName" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "ExternalTransferStatus" NOT NULL DEFAULT 'PENDING',
    "requestedByAuthId" UUID NOT NULL,
    "decidedByAuthId" UUID,
    "decisionNote" TEXT,
    "completedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "report" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExternalStudentTransfer_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ExternalStudentTransfer_schoolId_status_createdAt_idx" ON "ExternalStudentTransfer"("schoolId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "ExternalStudentTransfer_destinationSchoolId_status_createdA_idx" ON "ExternalStudentTransfer"("destinationSchoolId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "ExternalStudentTransfer_studentId_status_idx" ON "ExternalStudentTransfer"("studentId", "status");

-- AddForeignKey
ALTER TABLE "ExternalStudentTransfer" ADD CONSTRAINT "ExternalStudentTransfer_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExternalStudentTransfer" ADD CONSTRAINT "ExternalStudentTransfer_destinationSchoolId_fkey" FOREIGN KEY ("destinationSchoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExternalStudentTransfer" ADD CONSTRAINT "ExternalStudentTransfer_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

