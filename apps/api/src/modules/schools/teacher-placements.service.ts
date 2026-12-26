import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { OrganisationMembershipStatus, SchoolMembershipRole, SchoolMembershipStatus, SchoolStatus, TeacherAssignmentStatus, TeacherPlacementKind, TeacherPlacementStatus } from "@prisma/client";
import type { AuthenticatedUser } from "../../auth/authenticated-user";
import { PrismaService } from "../../database/prisma.service";
import { authorizeSchoolAdmin } from "./authorize-school-admin";

const include = {
  assignment: { include: { teacher: { select: { email: true } }, subjectOffering: { select: { subject: { select: { name: true } } } } } },
  school: { select: { name: true } },
} as const;

@Injectable()
export class TeacherPlacementsService {
  constructor(private readonly prisma: PrismaService) {}

  private async organisation(slug: string, user: AuthenticatedUser) {
    if (!user.emailConfirmedAt) throw new ForbiddenException("Verify your email first.");
    const org = await this.prisma.organisation.findUnique({ where: { slug }, select: { id: true } });
    if (!org) throw new NotFoundException("Organisation not found.");
    const member = await this.prisma.organisationMembership.findFirst({ where: {
      organisationId: org.id, authUserId: user.id, status: OrganisationMembershipStatus.ACTIVE,
      roleAssignments: { some: { role: { code: "ORGANISATION_ADMIN", permissions: { some: { permission: { code: "school.manage" } } } } } },
    }, select: { id: true } });
    if (!member) throw new ForbiddenException("Organisation administrator required.");
    return org;
  }

  async options(slug: string, user: AuthenticatedUser) {
    const org = await this.organisation(slug, user);
    const [teachers, offerings, placements] = await Promise.all([
      this.prisma.schoolMembership.findMany({ where: { role: SchoolMembershipRole.TEACHER, status: SchoolMembershipStatus.ACTIVE, authUserId: { not: null }, school: { organisationId: org.id, status: SchoolStatus.ACTIVE } }, select: { id: true, email: true, schoolId: true, school: { select: { name: true } } } }),
      this.prisma.subjectOffering.findMany({ where: { school: { organisationId: org.id, status: SchoolStatus.ACTIVE } }, select: { id: true, schoolId: true, school: { select: { name: true } }, subject: { select: { name: true } }, classArm: { select: { name: true, grade: { select: { name: true } } } }, term: { select: { name: true } } } }),
      this.prisma.teacherPlacement.findMany({ where: { school: { organisationId: org.id } }, include, orderBy: { createdAt: "desc" }, take: 100 }),
    ]);
    return { teachers, offerings, placements: placements.map((placement) => ({ ...placement, teacher: teachers.find((teacher) => teacher.id === placement.teacherMembershipId), offering: offerings.find((offering) => offering.id === placement.subjectOfferingId) })) };
  }

  async create(slug: string, user: AuthenticatedUser, input: { teacherId: string; offeringId: string; startsAt: string; endsAt?: string; kind?: TeacherPlacementKind; reason: string }) {
    const org = await this.organisation(slug, user);
    const kind = input.kind ?? TeacherPlacementKind.TEMPORARY;
    const startsAt = new Date(input.startsAt);
    const endsAt = input.endsAt ? new Date(input.endsAt) : null;
    if (!Number.isFinite(+startsAt) || (kind === TeacherPlacementKind.TEMPORARY && !endsAt) ||
      (endsAt && (!Number.isFinite(+endsAt) || endsAt <= startsAt || endsAt <= new Date() || +endsAt - +startsAt > 365 * 86400000)) ||
      (kind === TeacherPlacementKind.SHARED && endsAt) || startsAt < new Date(new Date().toISOString().slice(0, 10)))
      throw new BadRequestException("Choose a valid future placement period. Shared placements have no end date.");
    const [teacher, offering] = await Promise.all([
      this.prisma.schoolMembership.findFirst({ where: { id: input.teacherId, role: SchoolMembershipRole.TEACHER, status: SchoolMembershipStatus.ACTIVE, authUserId: { not: null }, school: { organisationId: org.id, status: SchoolStatus.ACTIVE } } }),
      this.prisma.subjectOffering.findFirst({ where: { id: input.offeringId, school: { organisationId: org.id, status: SchoolStatus.ACTIVE } } }),
    ]);
    if (!teacher || !offering || teacher.schoolId === offering.schoolId) throw new BadRequestException("Choose a teacher and an offering in different active schools.");
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.teacherPlacement.findFirst({ where: {
        teacherMembershipId: teacher.id, subjectOfferingId: offering.id, cancelledAt: null,
        status: { in: [TeacherPlacementStatus.PENDING, TeacherPlacementStatus.APPROVED] },
        ...(endsAt ? { startsAt: { lt: endsAt } } : {}),
        OR: [{ endsAt: null }, { endsAt: { gt: startsAt } }],
      } });
      if (existing) throw new ConflictException("An overlapping placement already exists.");
      const placement = await tx.teacherPlacement.create({ data: { schoolId: offering.schoolId, teacherMembershipId: teacher.id, subjectOfferingId: offering.id, startsAt, endsAt, kind, status: TeacherPlacementStatus.PENDING, reason: input.reason.trim(), createdByAuthId: user.id } });
      await tx.auditEvent.create({ data: { actorAuthId: user.id, actorEmail: user.email, action: "teacher.placement.requested", entityType: "teacher_placement", entityId: placement.id, details: { schoolId: offering.schoolId, teacherId: teacher.id } } });
      return placement;
    }, { isolationLevel: "Serializable" });
  }

  async history(slug: string, user: AuthenticatedUser) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, user);
    const homeTeachers = await this.prisma.schoolMembership.findMany({
      where: { schoolId: school.id, role: SchoolMembershipRole.TEACHER }, select: { id: true },
    });
    const rows = await this.prisma.teacherPlacement.findMany({
      where: { school: { organisationId: school.organisationId }, OR: [
        { schoolId: school.id }, { teacherMembershipId: { in: homeTeachers.map((t) => t.id) } },
      ] }, include: { school: { select: { name: true } } }, orderBy: { createdAt: "desc" }, take: 100,
    });
    const teachers = await this.prisma.schoolMembership.findMany({ where: { id: { in: rows.map((r) => r.teacherMembershipId) } }, select: { id: true, email: true } });
    return rows.map((row) => ({ ...row, teacher: teachers.find((t) => t.id === row.teacherMembershipId) }));
  }

  async incoming(slug: string, user: AuthenticatedUser) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, user);
    return this.prisma.teacherPlacement.findMany({ where: { schoolId: school.id }, include: {
      ...include,
      assignment: include.assignment,
    }, orderBy: { createdAt: "desc" }, take: 100 }).then(async (rows) => {
      const teachers = await this.prisma.schoolMembership.findMany({ where: { id: { in: rows.map((r) => r.teacherMembershipId) } }, select: { id: true, email: true, school: { select: { name: true } } } });
      const offerings = await this.prisma.subjectOffering.findMany({ where: { schoolId: school.id, id: { in: rows.map((r) => r.subjectOfferingId) } }, select: { id: true, subject: { select: { name: true } }, classArm: { select: { name: true, grade: { select: { name: true } } } } } });
      return rows.map((r) => ({ ...r, teacher: teachers.find((t) => t.id === r.teacherMembershipId), offering: offerings.find((o) => o.id === r.subjectOfferingId) }));
    });
  }

  async review(slug: string, user: AuthenticatedUser, id: string, approve: boolean, note: string) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, user);
    return this.prisma.$transaction(async (tx) => {
      const placement = await tx.teacherPlacement.findFirst({ where: { id, schoolId: school.id, status: TeacherPlacementStatus.PENDING, cancelledAt: null } });
      if (!placement) throw new ConflictException("Placement is no longer awaiting review.");
      if (approve) {
        if (placement.endsAt && placement.endsAt <= new Date()) throw new BadRequestException("Placement period has ended.");
        const teacher = await tx.schoolMembership.findFirst({ where: { id: placement.teacherMembershipId, status: SchoolMembershipStatus.ACTIVE, role: SchoolMembershipRole.TEACHER, authUserId: { not: null }, school: { organisationId: school.organisationId, status: SchoolStatus.ACTIVE } } });
        if (!teacher) throw new BadRequestException("Teacher is no longer active in this organisation.");
        await tx.teacherAssignment.create({ data: { schoolId: school.id, teacherMembershipId: placement.teacherMembershipId, subjectOfferingId: placement.subjectOfferingId, placementId: id } });
      }
      const result = await tx.teacherPlacement.update({ where: { id }, data: { status: approve ? TeacherPlacementStatus.APPROVED : TeacherPlacementStatus.REJECTED, reviewedAt: new Date(), reviewedByAuthId: user.id, reviewNote: note.trim() } });
      await tx.auditEvent.create({ data: { actorAuthId: user.id, actorEmail: user.email, action: approve ? "teacher.placement.approved" : "teacher.placement.rejected", entityType: "teacher_placement", entityId: id, details: { schoolId: school.id } } });
      return result;
    }, { isolationLevel: "Serializable" });
  }

  async cancel(slug: string, user: AuthenticatedUser, id: string) {
    const org = await this.organisation(slug, user);
    return this.prisma.$transaction(async (tx) => {
      const placement = await tx.teacherPlacement.findFirst({ where: { id, school: { organisationId: org.id }, cancelledAt: null } });
      if (!placement) throw new ConflictException("Placement is already cancelled or unavailable.");
      const now = new Date();
      await tx.teacherPlacement.update({ where: { id }, data: { cancelledAt: now, cancelledByAuthId: user.id } });
      await tx.teacherAssignment.updateMany({ where: { placementId: id }, data: { status: TeacherAssignmentStatus.ENDED, endedAt: now, endedByAuthId: user.id } });
      await tx.auditEvent.create({ data: { actorAuthId: user.id, actorEmail: user.email, action: "teacher.placement.cancelled", entityType: "teacher_placement", entityId: id, details: { schoolId: placement.schoolId } } });
      return { id };
    });
  }
}
