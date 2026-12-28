-- CreateTable
CREATE TABLE "FamilyPushSubscription" (
    "id" UUID NOT NULL,
    "authUserId" UUID NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FamilyPushSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FamilyPushDelivery" (
    "id" UUID NOT NULL,
    "updateId" UUID NOT NULL,
    "subscriptionId" UUID NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "claimedAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FamilyPushDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FamilyPushSubscription_endpoint_key" ON "FamilyPushSubscription"("endpoint");

-- CreateIndex
CREATE INDEX "FamilyPushSubscription_authUserId_idx" ON "FamilyPushSubscription"("authUserId");

-- CreateIndex
CREATE INDEX "FamilyPushDelivery_sentAt_nextAttemptAt_idx" ON "FamilyPushDelivery"("sentAt", "nextAttemptAt");

-- CreateIndex
CREATE UNIQUE INDEX "FamilyPushDelivery_updateId_subscriptionId_key" ON "FamilyPushDelivery"("updateId", "subscriptionId");

-- AddForeignKey
ALTER TABLE "FamilyPushDelivery" ADD CONSTRAINT "FamilyPushDelivery_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "FamilyPushSubscription"("id") ON DELETE CASCADE ON UPDATE CASCADE;

