ALTER TABLE "SchoolTransfer"
 ADD COLUMN "effectiveAt" TIMESTAMP(3), ADD COLUMN "agreementTerms" TEXT,
 ADD COLUMN "guardianNotifiedAt" TIMESTAMP(3), ADD COLUMN "agreementAcceptedAt" TIMESTAMP(3),
 ADD COLUMN "sourceAgreedAt" TIMESTAMP(3), ADD COLUMN "sourceAgreedByAuthId" UUID,
 ADD COLUMN "cancelledAt" TIMESTAMP(3), ADD COLUMN "cancelledByAuthId" UUID, ADD COLUMN "cancellationReason" TEXT,
 ADD COLUMN "executedAt" TIMESTAMP(3), ADD COLUMN "executionError" TEXT;
UPDATE "SchoolTransfer" SET "executedAt" = COALESCE("reviewedAt", "createdAt") WHERE "status" = 'ACCEPTED';
CREATE INDEX "SchoolTransfer_status_executedAt_effectiveAt_idx" ON "SchoolTransfer"("status","executedAt","effectiveAt");
