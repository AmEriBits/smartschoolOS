import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { DisciplineAppealStatus, EnrollmentStatus, Prisma, SchoolMembershipRole, SchoolMembershipStatus, SchoolStatus, StudentDisciplineKind } from "@prisma/client";
import type { AuthenticatedUser } from "../../auth/authenticated-user";
import { PrismaService } from "../../database/prisma.service";
import { authorizeSchoolAdmin } from "../schools/authorize-school-admin";
import { publishStudentFamilyUpdate } from "./student-family-updates";
import type { CreateDisciplineCaseDto, DisciplineReviewDto } from "./discipline-cases.dto";

@Injectable()
export class DisciplineCasesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(slug: string, actor: AuthenticatedUser) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, actor);
    const records = await this.prisma.studentDiscipline.findMany({
      where: { schoolId: school.id }, orderBy: { suspendedAt: "desc" }, take: 200,
      include: { student: { select: { id: true, firstName: true, lastName: true } }, appeals: { orderBy: { createdAt: "desc" } } },
    });
    const updates = await this.prisma.studentFamilyUpdate.findMany({
      where: { schoolId: school.id, disciplineId: { in: records.map((record) => record.id) } },
      select: { id: true, disciplineId: true },
    });
    const emails = updates.length ? await this.prisma.notificationEmail.findMany({
      where: { OR: updates.map((update) => ({ deduplicationKey: { startsWith: `family-update:${update.id}:` } })) },
      select: { deduplicationKey: true, sentAt: true, deliveryStatus: true },
    }) : [];
    return records.map((record) => {
      const ids = new Set(updates.filter((update) => update.disciplineId === record.id).map((update) => update.id));
      const related = emails.filter((email) => ids.has(email.deduplicationKey.split(":")[1]));
      return { ...record, notification: { recipients: related.length, sent: related.filter((email) => email.sentAt).length, delivered: related.filter(email => email.deliveryStatus === "delivered").length } };
    });
  }

  async create(slug: string, actor: AuthenticatedUser, input: CreateDisciplineCaseDto) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, actor);
    const startsAt = new Date(input.startsAt), incidentAt = new Date(input.incidentAt);
    const endsAt = input.endsAt ? new Date(input.endsAt) : null;
    const reviewDueAt = input.reviewDueAt ? new Date(input.reviewDueAt) : null;
    const now = new Date();
    if (+incidentAt > +now || +incidentAt > +startsAt || (reviewDueAt && +reviewDueAt < +startsAt))
      throw new BadRequestException("Check the incident, start and review dates.");
    if (input.kind === StudentDisciplineKind.SUSPENSION && (!endsAt || +endsAt <= +startsAt))
      throw new BadRequestException("A suspension requires an end after its start.");
    if (input.kind !== StudentDisciplineKind.SUSPENSION && endsAt)
      throw new BadRequestException("Only suspensions have an end date.");
    if (input.kind !== StudentDisciplineKind.SUSPENSION && +startsAt > +now)
      throw new BadRequestException("Warnings and departures take effect immediately.");
    try {
      return await this.prisma.$transaction(async (tx) => {
        const student = await tx.student.findFirst({ where: { id: input.studentId, schoolId: school.id,
          enrollments: { some: { status: EnrollmentStatus.ACTIVE } } }, select: { id: true, loginMembership: { select: { id: true, status: true } } } });
        if (!student) throw new NotFoundException("Enrolled student not found.");
        let active = await tx.studentDiscipline.findFirst({ where: { studentId: student.id, kind: "SUSPENSION", reinstatedAt: null } });
        if (active?.endsAt && active.endsAt <= now) {
          await tx.studentDiscipline.update({ where: { id: active.id }, data: { reinstatedAt: now, reinstatementReason: "Scheduled suspension ended" } });
          await publishStudentFamilyUpdate(tx, { schoolId: school.id, studentId: student.id, disciplineId: active.id, kind: "REINSTATED",
            title: "Suspension ended", message: "The scheduled suspension has ended." });
          active = null;
        }
        if (input.kind === "SUSPENSION" && active) throw new ConflictException("An open suspension already exists.");
        const departing = input.kind === "EXPULSION" || input.kind === "WITHDRAWAL";
        const enrollments = departing ? await tx.studentEnrollment.findMany({ where: { schoolId: school.id, studentId: student.id, status: "ACTIVE" }, select: { id: true } }) : [];
        const membershipId = departing && student.loginMembership && student.loginMembership.status !== "SUSPENDED" ? student.loginMembership.id : null;
        const record = await tx.studentDiscipline.create({ data: {
          schoolId: school.id, studentId: student.id, kind: input.kind, category: input.category.trim(),
          incidentAt, suspendedAt: startsAt, endsAt, reviewDueAt, reason: input.reason.trim(), notice: input.notice.trim(),
          suspendedByAuthId: actor.id, endedEnrollmentIds: enrollments.map((item) => item.id), suspendedMembershipId: membershipId,
          previousMembershipStatus: membershipId ? student.loginMembership?.status : null,
        } });
        if (departing) {
          await tx.studentEnrollment.updateMany({ where: { id: { in: enrollments.map((item) => item.id) }, status: "ACTIVE" },
            data: { status: "ENDED", endsAt: now, endedByAuthId: actor.id, transferReason: input.kind } });
          if (membershipId) await tx.schoolMembership.update({ where: { id: membershipId }, data: { status: SchoolMembershipStatus.SUSPENDED } });
          if (active) await tx.studentDiscipline.update({ where: { id: active.id }, data: { reinstatedAt: now, reinstatedByAuthId: actor.id, reinstatementReason: input.kind } });
        }
        await publishStudentFamilyUpdate(tx, { schoolId: school.id, studentId: student.id, disciplineId: record.id, kind: "DISCIPLINE",
          title: input.kind === "WITHDRAWAL" ? "Student withdrawal recorded" : input.kind === "EXPULSION" ? "Expulsion decision recorded" : input.kind === "WARNING" ? "School warning" : "Suspension recorded",
          message: input.notice.trim() });
        await tx.auditEvent.create({ data: { actorAuthId: actor.id, actorEmail: actor.email, action: "student.discipline.created", entityType: "student_discipline", entityId: record.id, details: { schoolId: school.id, studentId: student.id, kind: input.kind } } });
        return record;
      }, { isolationLevel: "Serializable" });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2002", "P2034"].includes(error.code)) throw new ConflictException("The student record changed. Refresh and retry.");
      throw error;
    }
  }

  async appeal(id: string, actor: AuthenticatedUser, statement: string) {
    if (!actor.emailConfirmedAt) throw new ForbiddenException("Verify your email first.");
    return this.prisma.$transaction(async (tx) => {
      const record = await tx.studentDiscipline.findFirst({ where: { id, reviewedAt: null, kind: { not: "WITHDRAWAL" },
        school: { status: SchoolStatus.ACTIVE }, student: { guardianLinks: { some: { status: "ACTIVE",
          guardianMembership: { authUserId: actor.id, role: SchoolMembershipRole.PARENT, status: SchoolMembershipStatus.ACTIVE },
          permissions: { path: ["communication"], equals: true },
        } } } }, select: { id: true, schoolId: true, studentId: true } });
      if (!record) throw new NotFoundException("An appealable decision was not found.");
      if (await tx.disciplineAppeal.findUnique({ where: { disciplineId_guardianAuthId: { disciplineId: id, guardianAuthId: actor.id } } }))
        throw new ConflictException("You have already appealed this decision.");
      const appeal = await tx.disciplineAppeal.create({ data: { disciplineId: id, guardianAuthId: actor.id, statement: statement.trim() } });
      await tx.auditEvent.create({ data: { actorAuthId: actor.id, actorEmail: actor.email, action: "student.discipline.appealed", entityType: "discipline_appeal", entityId: appeal.id, details: { schoolId: record.schoolId, studentId: record.studentId } } });
      return { id: appeal.id, status: appeal.status };
    });
  }

  async review(slug: string, actor: AuthenticatedUser, id: string, input: DisciplineReviewDto) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, actor);
    return this.prisma.$transaction(async (tx) => {
      const record = await tx.studentDiscipline.findFirst({ where: { id, schoolId: school.id, reviewedAt: null }, include: { appeals: true } });
      if (!record) throw new ConflictException("This case has already been reviewed or is unavailable.");
      if (input.appealId && !record.appeals.some((a) => a.id === input.appealId && a.status === "PENDING"))
        throw new BadRequestException("The appeal is not pending for this case.");
      const now = new Date();
      const updated = await tx.studentDiscipline.updateMany({ where: { id, reviewedAt: null }, data: {
        reviewedAt: now, reviewedByAuthId: actor.id, reviewOutcome: input.outcome, reviewNotes: input.notes.trim(),
        ...(input.outcome === "OVERTURNED" && record.kind === "SUSPENSION" && !record.reinstatedAt
          ? { reinstatedAt: now, reinstatedByAuthId: actor.id, reinstatementReason: "Decision overturned on review" } : {}),
      } });
      if (!updated.count) throw new ConflictException("Case already reviewed.");
      if (input.outcome === "OVERTURNED" && (record.kind === "EXPULSION" || record.kind === "WITHDRAWAL")) {
        const active = await tx.studentEnrollment.count({ where: { studentId: record.studentId, status: "ACTIVE" } });
        if (active) throw new ConflictException("Student already has an active enrolment; review placement manually.");
        await tx.studentEnrollment.updateMany({ where: { id: { in: record.endedEnrollmentIds }, studentId: record.studentId, status: "ENDED", transferReason: "EXPULSION" },
          data: { status: "ACTIVE", endsAt: null, endedByAuthId: null, transferReason: null } });
        if (record.suspendedMembershipId) await tx.schoolMembership.updateMany({ where: { id: record.suspendedMembershipId, status: "SUSPENDED" }, data: { status: record.previousMembershipStatus ?? SchoolMembershipStatus.ACTIVE } });
      }
      await tx.disciplineAppeal.updateMany({ where: { disciplineId: id, status: "PENDING" }, data: {
        status: input.outcome as DisciplineAppealStatus, decisionNote: input.notice.trim(), decidedByAuthId: actor.id, decidedAt: now,
      } });
      await publishStudentFamilyUpdate(tx, { schoolId: school.id, studentId: record.studentId, disciplineId: record.id, kind: "DISCIPLINE_REVIEW",
        title: "Discipline review completed", message: input.notice.trim() });
      await tx.auditEvent.create({ data: { actorAuthId: actor.id, actorEmail: actor.email, action: "student.discipline.reviewed", entityType: "student_discipline", entityId: id, details: { schoolId: school.id, outcome: input.outcome } } });
      return { id, outcome: input.outcome };
    }, { isolationLevel: "Serializable" });
  }

  async expire() {
    const now = new Date();
    const expired = await this.prisma.studentDiscipline.findMany({ where: { kind: "SUSPENSION", reinstatedAt: null, endsAt: { lte: now } }, select: { id: true, schoolId: true, studentId: true } });
    for (const record of expired) await this.prisma.$transaction(async (tx) => {
      const changed = await tx.studentDiscipline.updateMany({ where: { id: record.id, reinstatedAt: null }, data: { reinstatedAt: now, reinstatementReason: "Scheduled suspension ended" } });
      if (changed.count) await publishStudentFamilyUpdate(tx, { schoolId: record.schoolId, studentId: record.studentId, disciplineId: record.id,
        kind: "REINSTATED", title: "Suspension ended", message: "The scheduled suspension has ended." });
    });
    return { processed: expired.length };
  }
}
