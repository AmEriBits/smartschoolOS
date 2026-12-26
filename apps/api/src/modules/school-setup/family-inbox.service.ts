import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, SchoolMembershipRole, SchoolMembershipStatus, SchoolStatus } from "@prisma/client";
import type { AuthenticatedUser } from "../../auth/authenticated-user";
import { PrismaService } from "../../database/prisma.service";
import { authorizeSchoolAdmin } from "../schools/authorize-school-admin";

@Injectable()
export class FamilyInboxService {
  constructor(private readonly prisma: PrismaService) {}

  private async visibleChildren(db: Prisma.TransactionClient, user: AuthenticatedUser) {
    if (!user.emailConfirmedAt) throw new ForbiddenException("Verify your email first.");
    const memberships = await db.schoolMembership.findMany({
      where: { authUserId: user.id, role: SchoolMembershipRole.PARENT, status: SchoolMembershipStatus.ACTIVE,
        school: { status: SchoolStatus.ACTIVE },
        roleAssignments: { some: { role: { code: "PARENT", permissions: { some: { permission: { code: "guardian.child.read" } } } } } } },
      select: { schoolId: true, guardianRelationships: { where: { status: "ACTIVE" }, select: { studentId: true, schoolId: true, permissions: true } } },
    });
    return memberships.flatMap((m) => m.guardianRelationships.filter((r) =>
      r.schoolId === m.schoolId && (r.permissions as Record<string, boolean>).communication === true,
    ).map((r) => ({ studentId: r.studentId, schoolId: r.schoolId })));
  }

  private async visibleUpdate(db: Prisma.TransactionClient, user: AuthenticatedUser, id: string) {
    const children = await this.visibleChildren(db, user);
    const update = children.length ? await db.studentFamilyUpdate.findFirst({ where: { id, OR: children } }) : null;
    if (!update) throw new NotFoundException("Family update not found.");
    return update;
  }

  async list(user: AuthenticatedUser, cursor?: string) {
    const children = await this.visibleChildren(this.prisma, user);
    if (!children.length) return { messages: [], nextCursor: null, unread: 0 };
    const where = { OR: children };
    const [rows, unread] = await Promise.all([
      this.prisma.studentFamilyUpdate.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}), take: 51,
        include: { student: { select: { firstName: true, lastName: true } }, receipts: { where: { guardianAuthId: user.id } } } }),
      this.prisma.studentFamilyUpdate.count({ where: { ...where, receipts: { none: { guardianAuthId: user.id, readAt: { not: null } } } } }),
    ]);
    return { messages: rows.slice(0, 50).map(({ receipts, ...row }) => ({ ...row, receipt: receipts[0] ?? null })),
      nextCursor: rows.length > 50 ? rows[49].id : null, unread };
  }

  async respond(user: AuthenticatedUser, id: string, action: "read" | "acknowledge" | "appeal", statement?: string) {
    return this.prisma.$transaction(async (tx) => {
      const update = await this.visibleUpdate(tx, user, id);
      const key = { updateId_guardianAuthId: { updateId: id, guardianAuthId: user.id } };
      const existing = await tx.familyMessageReceipt.findUnique({ where: key });
      const now = new Date();
      if (action === "appeal") {
        if (update.disciplineId) throw new BadRequestException("Use the discipline appeal form for this decision.");
        if (!statement || statement.trim().length < 8 || statement.trim().length > 2000) throw new BadRequestException("Enter an appeal of 8 to 2000 characters.");
        if (existing?.appealAt) throw new ConflictException("You have already appealed this message.");
      }
      const changes = {
        readAt: existing?.readAt ?? now,
        ...(action === "acknowledge" ? { acknowledgedAt: existing?.acknowledgedAt ?? now } : {}),
        ...(action === "appeal" ? { appealStatement: statement!.trim(), appealAt: now } : {}),
      };
      const receipt = await tx.familyMessageReceipt.upsert({ where: key,
        create: { updateId: id, guardianAuthId: user.id, ...changes }, update: changes });
      await tx.auditEvent.create({ data: { actorAuthId: user.id, action: `family.message.${action}`, entityType: "family_message", entityId: id, details: { schoolId: update.schoolId } } });
      return receipt;
    }, { isolationLevel: "Serializable" });
  }

  async schoolMessages(slug: string, user: AuthenticatedUser) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, user);
    return this.prisma.studentFamilyUpdate.findMany({ where: { schoolId: school.id },
      orderBy: { createdAt: "desc" }, take: 100,
      include: { student: { select: { firstName: true, lastName: true } },
        receipts: { select: { readAt: true, acknowledgedAt: true } } } });
  }

  async schoolAppeals(slug: string, user: AuthenticatedUser) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, user);
    return this.prisma.familyMessageReceipt.findMany({ where: { appealAt: { not: null }, update: { schoolId: school.id } },
      include: { update: { include: { student: { select: { firstName: true, lastName: true } } } } }, orderBy: { appealAt: "desc" }, take: 100 });
  }

  async review(slug: string, user: AuthenticatedUser, id: string, response: string) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, user);
    return this.prisma.$transaction(async (tx) => {
      const changed = await tx.familyMessageReceipt.updateMany({ where: { id, appealAt: { not: null }, appealReviewedAt: null, update: { schoolId: school.id } },
        data: { appealResponse: response.trim(), appealReviewedAt: new Date(), appealReviewedByAuthId: user.id } });
      if (!changed.count) throw new ConflictException("Appeal is unavailable or already answered.");
      const receipt = await tx.familyMessageReceipt.findUnique({ where: { id } });
      const guardian = receipt ? await tx.schoolMembership.findFirst({ where: {
        schoolId: school.id, authUserId: receipt.guardianAuthId, role: SchoolMembershipRole.PARENT,
        status: SchoolMembershipStatus.ACTIVE,
      }, select: { email: true } }) : null;
      if (guardian) await tx.notificationEmail.create({ data: {
        deduplicationKey: `family-appeal-response:${id}`, recipient: guardian.email.toLowerCase(),
        subject: "SmartSchools family appeal response",
        body: "Your school has responded to a family appeal. Sign in to your SmartSchools family workspace to read the response.",
      } });
      await tx.auditEvent.create({ data: { actorAuthId: user.id, action: "family.message.appeal.reviewed", entityType: "family_message_receipt", entityId: id, details: { schoolId: school.id } } });
      return { id };
    });
  }
}
