CREATE TABLE "FamilyMessageReceipt" (
  "id" UUID NOT NULL, "updateId" UUID NOT NULL, "guardianAuthId" UUID NOT NULL,
  "readAt" TIMESTAMP(3), "acknowledgedAt" TIMESTAMP(3), "appealStatement" TEXT,
  "appealAt" TIMESTAMP(3), "appealResponse" TEXT, "appealReviewedAt" TIMESTAMP(3),
  "appealReviewedByAuthId" UUID,
  CONSTRAINT "FamilyMessageReceipt_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "FamilyMessageReceipt_updateId_guardianAuthId_key" ON "FamilyMessageReceipt"("updateId","guardianAuthId");
CREATE INDEX "FamilyMessageReceipt_guardianAuthId_idx" ON "FamilyMessageReceipt"("guardianAuthId");
ALTER TABLE "FamilyMessageReceipt" ADD CONSTRAINT "FamilyMessageReceipt_updateId_fkey" FOREIGN KEY ("updateId") REFERENCES "StudentFamilyUpdate"("id") ON DELETE CASCADE ON UPDATE CASCADE;
