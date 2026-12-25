import { ConflictException } from "@nestjs/common";
import { Prisma } from "@prisma/client";

const PROFILE_EMAIL_CONFLICT_MESSAGE =
  "This email is already linked to another SmartSchools account. Sign in with the account originally used for this email, or contact the platform administrator to review the account link.";

export async function upsertProfileForAuthUser(
  transaction: Prisma.TransactionClient,
  authUserId: string,
  email: string,
): Promise<{ id: string }> {
  try {
    return await transaction.profile.upsert({
      where: { authUserId },
      create: { authUserId, email: email.trim().toLowerCase() },
      update: { email: email.trim().toLowerCase() },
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
