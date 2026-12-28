-- AlterTable
ALTER TABLE "NotificationEmail" ADD COLUMN     "deliveryCheckedAt" TIMESTAMP(3),
ADD COLUMN     "deliveryStatus" TEXT,
ADD COLUMN     "providerMessageId" TEXT;

-- CreateIndex
CREATE INDEX "NotificationEmail_deliveryCheckedAt_idx" ON "NotificationEmail"("deliveryCheckedAt");

