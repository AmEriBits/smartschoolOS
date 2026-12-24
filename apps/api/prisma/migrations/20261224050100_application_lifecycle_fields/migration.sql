ALTER TABLE "SchoolApplication"
  ADD COLUMN "officialDomain" TEXT,
  ADD COLUMN "expiresAt" TIMESTAMP(3);

CREATE INDEX "SchoolApplication_registrationNumber_status_idx"
  ON "SchoolApplication"("registrationNumber", "status");

CREATE INDEX "SchoolApplication_officialDomain_status_idx"
  ON "SchoolApplication"("officialDomain", "status");

CREATE INDEX "SchoolApplication_expiresAt_status_idx"
  ON "SchoolApplication"("expiresAt", "status");

CREATE UNIQUE INDEX "SchoolApplication_registrationNumber_active_key"
  ON "SchoolApplication"("registrationNumber")
  WHERE "registrationNumber" IS NOT NULL
    AND "status" IN ('PENDING_REVIEW', 'APPROVED', 'PROVISIONING', 'ACTIVE');

CREATE UNIQUE INDEX "SchoolApplication_officialDomain_active_key"
  ON "SchoolApplication"("officialDomain")
  WHERE "officialDomain" IS NOT NULL
    AND "status" IN ('PENDING_REVIEW', 'APPROVED', 'PROVISIONING', 'ACTIVE');
