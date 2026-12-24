ALTER TABLE "SchoolApplication"
DROP CONSTRAINT "SchoolApplication_organisationId_key";

CREATE INDEX "SchoolApplication_organisationId_status_idx"
ON "SchoolApplication"("organisationId", "status");
