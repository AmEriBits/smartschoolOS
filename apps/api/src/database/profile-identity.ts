import { ConflictException } from "@nestjs/common";
import { Prisma } from "@prisma/client";

const PROFILE_EMAIL_CONFLICT_MESSAGE =
  "This email is linked to SmartSchools school or family records and cannot be moved automatically. Contact the platform administrator to review the existing account.";

export async function upsertProfileForAuthUser(
  transaction: Prisma.TransactionClient,
  authUserId: string,
  email: string,
): Promise<{ id: string }> {
  try {
    const normalizedEmail = email.trim().toLowerCase();
    const existingProfile = await transaction.profile.findUnique({
      where: { email: normalizedEmail },
      select: {
        id: true,
        authUserId: true,
        _count: {
          select: {
            organisationMemberships: true,
            schoolMemberships: true,
            studentProfiles: true,
            guardianRelationships: true,
          },
        },
      },
    });

    if (existingProfile && existingProfile.authUserId !== authUserId) {
      const hasLinkedRecords = Object.values(existingProfile._count).some((count) => count > 0);
      if (hasLinkedRecords) {
        throw new ConflictException(PROFILE_EMAIL_CONFLICT_MESSAGE);
      }

      const reclaimed = await transaction.profile.updateMany({
        where: { id: existingProfile.id, authUserId: existingProfile.authUserId },
        data: { authUserId },
      });
      if (reclaimed.count !== 1) {
        throw new ConflictException(PROFILE_EMAIL_CONFLICT_MESSAGE);
      }

      return { id: existingProfile.id };
    }

    return await transaction.profile.upsert({
      where: { authUserId },
      create: { authUserId, email: normalizedEmail },
      update: { email: normalizedEmail },
      select: { id: true },
    });
  } catch (error) {
    const target =
      error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002"
        ? error.meta?.target
        : undefined;
    const emailConflict = Array.isArray(target)
      ? target.includes("email")
      : typeof target === "string" && target.includes("email");

    if (emailConflict) {
      throw new ConflictException(PROFILE_EMAIL_CONFLICT_MESSAGE);
    }

    throw error;
  }
}
