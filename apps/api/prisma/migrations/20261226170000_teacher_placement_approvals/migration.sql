CREATE TYPE "TeacherPlacementKind" AS ENUM ('TEMPORARY', 'SHARED');
CREATE TYPE "TeacherPlacementStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
ALTER TABLE "TeacherPlacement"
  ALTER COLUMN "endsAt" DROP NOT NULL,
  ADD COLUMN "kind" "TeacherPlacementKind" NOT NULL DEFAULT 'TEMPORARY',
  ADD COLUMN "status" "TeacherPlacementStatus" NOT NULL DEFAULT 'APPROVED',
  ADD COLUMN "reviewedAt" TIMESTAMP(3),
  ADD COLUMN "reviewedByAuthId" UUID,
  ADD COLUMN "reviewNote" TEXT;
