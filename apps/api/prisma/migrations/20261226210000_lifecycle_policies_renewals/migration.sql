-- AlterTable
ALTER TABLE "School" ADD COLUMN     "requireExternalTransferAcknowledgement" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "StudentFamilyUpdate" ADD COLUMN     "externalTransferId" UUID;

-- CreateTable
CREATE TABLE "TeacherPlacementRenewal" (
    "id" UUID NOT NULL,
    "schoolId" UUID NOT NULL,
    "sourcePlacementId" UUID NOT NULL,
    "targetOfferingId" UUID NOT NULL,
    "dueAt" TIMESTAMP(3) NOT NULL,
    "createdByAuthId" UUID NOT NULL,
    "generatedPlacementId" UUID,
    "lastError" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeacherPlacementRenewal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "TeacherPlacementRenewal_sourcePlacementId_key" ON "TeacherPlacementRenewal"("sourcePlacementId");

-- CreateIndex
CREATE INDEX "TeacherPlacementRenewal_schoolId_dueAt_idx" ON "TeacherPlacementRenewal"("schoolId", "dueAt");

-- CreateIndex
CREATE INDEX "TeacherPlacementRenewal_dueAt_cancelledAt_idx" ON "TeacherPlacementRenewal"("dueAt", "cancelledAt");

