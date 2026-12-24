CREATE TYPE "PlatformOperatorRole" AS ENUM ('SUPER_ADMIN', 'OPERATOR');
CREATE TYPE "PlatformOperatorStatus" AS ENUM ('INVITED', 'ACTIVE', 'REVOKED');

ALTER TABLE "PlatformOperator"
  ADD COLUMN "role" "PlatformOperatorRole" NOT NULL DEFAULT 'OPERATOR',
  ADD COLUMN "status" "PlatformOperatorStatus" NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN "invitedByAuthId" UUID,
  ADD COLUMN "invitedAt" TIMESTAMP(3),
  ADD COLUMN "acceptedAt" TIMESTAMP(3);

UPDATE "PlatformOperator"
SET
  "role" = CASE WHEN "active" THEN 'SUPER_ADMIN'::"PlatformOperatorRole" ELSE 'OPERATOR'::"PlatformOperatorRole" END,
  "status" = CASE WHEN "active" THEN 'ACTIVE'::"PlatformOperatorStatus" ELSE 'REVOKED'::"PlatformOperatorStatus" END,
  "acceptedAt" = CASE WHEN "active" THEN "createdAt" ELSE NULL END;

ALTER TABLE "PlatformOperator"
  ALTER COLUMN "authUserId" DROP NOT NULL,
  ALTER COLUMN "status" SET DEFAULT 'INVITED',
  DROP COLUMN "active";

CREATE UNIQUE INDEX "PlatformOperator_email_key" ON "PlatformOperator"("email");
