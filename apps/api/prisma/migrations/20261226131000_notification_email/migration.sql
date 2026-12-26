CREATE TABLE "NotificationEmail" (
  "id" UUID NOT NULL,
  "deduplicationKey" TEXT NOT NULL,
  "recipient" TEXT NOT NULL,
  "subject" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "claimedAt" TIMESTAMP(3),
  "sentAt" TIMESTAMP(3),
  "lastError" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "NotificationEmail_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "NotificationEmail_deduplicationKey_key" ON "NotificationEmail"("deduplicationKey");
CREATE INDEX "NotificationEmail_sentAt_nextAttemptAt_idx" ON "NotificationEmail"("sentAt","nextAttemptAt");
