CREATE TYPE "PlatformBillingInterval" AS ENUM ('MONTHLY', 'ANNUAL');
CREATE TYPE "PlatformSubscriptionStatus" AS ENUM ('ACTIVE', 'PAST_DUE', 'CANCELLED');
CREATE TYPE "PlatformInvoiceStatus" AS ENUM ('OPEN', 'PAID', 'VOID');
CREATE TYPE "PlatformInvoicePaymentMethod" AS ENUM ('MANUAL', 'PAYSTACK', 'BANK_TRANSFER');
CREATE TYPE "PlatformInvoicePaymentStatus" AS ENUM ('PENDING', 'CONFIRMED', 'REJECTED');

CREATE TABLE "PlatformBillingPlan" (
  "id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "description" TEXT,
  "amountKobo" INTEGER NOT NULL,
  "interval" "PlatformBillingInterval" NOT NULL DEFAULT 'MONTHLY',
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PlatformBillingPlan_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "SchoolPlatformSubscription" (
  "id" UUID NOT NULL,
  "schoolId" UUID NOT NULL,
  "planId" UUID NOT NULL,
  "status" "PlatformSubscriptionStatus" NOT NULL DEFAULT 'ACTIVE',
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "currentPeriodStart" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "currentPeriodEnd" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SchoolPlatformSubscription_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "PlatformInvoice" (
  "id" UUID NOT NULL,
  "schoolId" UUID NOT NULL,
  "subscriptionId" UUID NOT NULL,
  "reference" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "amountKobo" INTEGER NOT NULL,
  "currency" TEXT NOT NULL DEFAULT 'NGN',
  "periodStart" TIMESTAMP(3),
  "periodEnd" TIMESTAMP(3),
  "dueAt" TIMESTAMP(3) NOT NULL,
  "status" "PlatformInvoiceStatus" NOT NULL DEFAULT 'OPEN',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PlatformInvoice_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "PlatformInvoicePayment" (
  "id" UUID NOT NULL,
  "invoiceId" UUID NOT NULL,
  "reference" TEXT NOT NULL,
  "amountKobo" INTEGER NOT NULL,
  "method" "PlatformInvoicePaymentMethod" NOT NULL DEFAULT 'MANUAL',
  "status" "PlatformInvoicePaymentStatus" NOT NULL DEFAULT 'PENDING',
  "recordedByAuthId" UUID,
  "paidAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PlatformInvoicePayment_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PlatformBillingPlan_code_key" ON "PlatformBillingPlan"("code");
CREATE INDEX "PlatformBillingPlan_isActive_name_idx" ON "PlatformBillingPlan"("isActive", "name");
CREATE UNIQUE INDEX "SchoolPlatformSubscription_schoolId_key" ON "SchoolPlatformSubscription"("schoolId");
CREATE INDEX "SchoolPlatformSubscription_status_currentPeriodEnd_idx" ON "SchoolPlatformSubscription"("status", "currentPeriodEnd");
CREATE UNIQUE INDEX "PlatformInvoice_reference_key" ON "PlatformInvoice"("reference");
CREATE INDEX "PlatformInvoice_schoolId_status_dueAt_idx" ON "PlatformInvoice"("schoolId", "status", "dueAt");
CREATE UNIQUE INDEX "PlatformInvoicePayment_reference_key" ON "PlatformInvoicePayment"("reference");
CREATE INDEX "PlatformInvoicePayment_invoiceId_paidAt_idx" ON "PlatformInvoicePayment"("invoiceId", "paidAt");
ALTER TABLE "SchoolPlatformSubscription" ADD CONSTRAINT "SchoolPlatformSubscription_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SchoolPlatformSubscription" ADD CONSTRAINT "SchoolPlatformSubscription_planId_fkey" FOREIGN KEY ("planId") REFERENCES "PlatformBillingPlan"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PlatformInvoice" ADD CONSTRAINT "PlatformInvoice_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PlatformInvoice" ADD CONSTRAINT "PlatformInvoice_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "SchoolPlatformSubscription"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PlatformInvoicePayment" ADD CONSTRAINT "PlatformInvoicePayment_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "PlatformInvoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
