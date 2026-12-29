CREATE TYPE "FeePaymentStatus" AS ENUM ('PENDING', 'CONFIRMED', 'REJECTED');
CREATE TYPE "FeePaymentMethod" AS ENUM ('CASH', 'BANK_TRANSFER', 'POS', 'OTHER');

CREATE TABLE "FeeCharge" (
  "id" UUID NOT NULL,
  "schoolId" UUID NOT NULL,
  "classArmId" UUID NOT NULL,
  "termId" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "amountKobo" INTEGER NOT NULL,
  "dueAt" TIMESTAMP(3),
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdByAuthId" UUID NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "FeeCharge_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FeePayment" (
  "id" UUID NOT NULL,
  "schoolId" UUID NOT NULL,
  "feeChargeId" UUID NOT NULL,
  "studentId" UUID NOT NULL,
  "amountKobo" INTEGER NOT NULL,
  "method" "FeePaymentMethod" NOT NULL,
  "status" "FeePaymentStatus" NOT NULL DEFAULT 'PENDING',
  "reference" TEXT NOT NULL,
  "note" TEXT,
  "recordedByAuthId" UUID,
  "reconciledByAuthId" UUID,
  "reconciledAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "FeePayment_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "FeeCharge_schoolId_classArmId_termId_isActive_idx" ON "FeeCharge"("schoolId", "classArmId", "termId", "isActive");
CREATE UNIQUE INDEX "FeePayment_schoolId_reference_key" ON "FeePayment"("schoolId", "reference");
CREATE INDEX "FeePayment_schoolId_status_createdAt_idx" ON "FeePayment"("schoolId", "status", "createdAt");
CREATE INDEX "FeePayment_studentId_feeChargeId_status_idx" ON "FeePayment"("studentId", "feeChargeId", "status");

ALTER TABLE "FeeCharge" ADD CONSTRAINT "FeeCharge_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FeeCharge" ADD CONSTRAINT "FeeCharge_classArmId_fkey" FOREIGN KEY ("classArmId") REFERENCES "ClassArm"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FeeCharge" ADD CONSTRAINT "FeeCharge_termId_fkey" FOREIGN KEY ("termId") REFERENCES "Term"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FeePayment" ADD CONSTRAINT "FeePayment_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FeePayment" ADD CONSTRAINT "FeePayment_feeChargeId_fkey" FOREIGN KEY ("feeChargeId") REFERENCES "FeeCharge"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FeePayment" ADD CONSTRAINT "FeePayment_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student"("id") ON DELETE CASCADE ON UPDATE CASCADE;
