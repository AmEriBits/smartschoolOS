ALTER TABLE "SchoolApplication"
  ADD COLUMN "schoolAddress" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "ownershipType" TEXT NOT NULL DEFAULT 'Other',
  ADD COLUMN "registrationNumber" TEXT,
  ADD COLUMN "contactName" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "contactPhone" TEXT NOT NULL DEFAULT '';

UPDATE "SchoolApplication"
SET "schoolAddress" = "location",
    "contactName" = "contactEmail"
WHERE "schoolAddress" = '';

ALTER TABLE "SchoolApplication"
  ALTER COLUMN "schoolAddress" DROP DEFAULT,
  ALTER COLUMN "ownershipType" DROP DEFAULT,
  ALTER COLUMN "contactName" DROP DEFAULT,
  ALTER COLUMN "contactPhone" DROP DEFAULT;

ALTER TABLE "School"
  ADD COLUMN "address" TEXT,
  ADD COLUMN "ownershipType" TEXT;

UPDATE "School"
SET "address" = "location"
WHERE "address" IS NULL;
