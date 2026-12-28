import type { Prisma } from "@prisma/client";

export async function publishStudentFamilyUpdate(
  tx: Prisma.TransactionClient,
  input: { schoolId: string; studentId: string; disciplineId?: string; externalTransferId?: string; kind: "EXTERNAL_TRANSFER" | "ATTENDANCE" | "ATTENDANCE_CORRECTION" | "SUSPENDED" | "REINSTATED" | "CLASS_TRANSFER" | "SCHOOL_TRANSFER" | "SCHOOL_TRANSFER_PROPOSED" | "SCHOOL_TRANSFER_APPROVED" | "SCHOOL_TRANSFER_CANCELLED" | "DISCIPLINE" | "DISCIPLINE_REVIEW"; title: string; message: string },
) {
  const update = await tx.studentFamilyUpdate.create({ data: input });
  const links = await tx.guardianRelationship.findMany({
    where: { schoolId: input.schoolId, studentId: input.studentId, status: "ACTIVE",
      guardianMembership: { status: "ACTIVE", role: "PARENT" } },
    select: { permissions: true, guardianMembership: { select: { email: true, authUserId: true } } },
  });
  const recipients = new Set(links.filter((link) =>
    (link.permissions as Record<string, boolean>).communication === true,
  ).map((link) => link.guardianMembership.email.toLowerCase()));
  for (const recipient of recipients) {
    await tx.notificationEmail.create({ data: {
      deduplicationKey: `family-update:${update.id}:${recipient}`,
      recipient, subject: "SmartSchools family update",
      body: "Your school has posted an update about a linked student. Sign in to your SmartSchools family workspace to read it. Contact the school if you have questions.",
    } });
  }
  const guardianIds = links.filter(link => (link.permissions as Record<string, boolean>).communication === true)
    .flatMap(link => link.guardianMembership.authUserId ? [link.guardianMembership.authUserId] : []);
  if (guardianIds.length) {
    const subscriptions = await tx.familyPushSubscription.findMany({ where: { authUserId: { in: guardianIds } }, select: { id: true } });
    if (subscriptions.length) await tx.familyPushDelivery.createMany({
      data: subscriptions.map(s => ({ updateId: update.id, subscriptionId: s.id })), skipDuplicates: true,
    });
  }
  return update;
}
