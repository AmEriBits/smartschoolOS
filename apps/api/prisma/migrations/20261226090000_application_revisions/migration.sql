ALTER TABLE "SchoolApplication" ADD COLUMN "supersedesApplicationId" UUID;
CREATE INDEX "SchoolApplication_supersedesApplicationId_idx" ON "SchoolApplication"("supersedesApplicationId");
ALTER TABLE "SchoolApplication" ADD CONSTRAINT "SchoolApplication_supersedesApplicationId_fkey"
  FOREIGN KEY ("supersedesApplicationId") REFERENCES "SchoolApplication"("id") ON DELETE SET NULL ON UPDATE CASCADE;
