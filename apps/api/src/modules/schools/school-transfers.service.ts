import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import {
  EnrollmentStatus, OrganisationMembershipStatus, Prisma, SchoolMembershipRole,
  SchoolMembershipStatus, SchoolStatus, SchoolTransferKind, SchoolTransferStatus, TeacherAssignmentStatus,
} from "@prisma/client";
import type { AuthenticatedUser } from "../../auth/authenticated-user";
import { PrismaService } from "../../database/prisma.service";
import { publishStudentFamilyUpdate } from "../school-setup/student-family-updates";
import { NotificationEmailService } from "./notification-email.service";
import { authorizeSchoolAdmin } from "./authorize-school-admin";
import type { CreateSchoolTransferDto } from "./school-transfers.dto";

const transferInclude = {
  sourceSchool: { select: { id: true, name: true } },
  targetSchool: { select: { id: true, name: true } },
  sourceStudent: { select: { id: true, firstName: true, lastName: true } },
  sourceTeacher: { select: { id: true, email: true } },
  targetClass: { select: { id: true, name: true, grade: { select: { name: true } }, academicYear: { select: { name: true } } } },
} satisfies Prisma.SchoolTransferInclude;

@Injectable()
export class SchoolTransfersService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  onModuleInit() {
    if (!process.env.VERCEL) {
      this.timer = setInterval(() => void this.executeDue().catch(() => undefined), 60_000);
      this.timer.unref();
    }
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }
  constructor(private readonly prisma: PrismaService, private readonly emails: NotificationEmailService) {}

  private async organisation(slug: string, actor: AuthenticatedUser) {
    const organisation = await this.prisma.organisation.findUnique({ where: { slug }, select: { id: true } });
    if (!organisation) throw new NotFoundException("Organisation not found.");
    const membership = await this.prisma.organisationMembership.findFirst({
      where: {
        organisationId: organisation.id, authUserId: actor.id, status: OrganisationMembershipStatus.ACTIVE,
        roleAssignments: { some: { role: { code: "ORGANISATION_ADMIN", permissions: { some: { permission: { code: "school.manage" } } } } } },
      },
      select: { id: true },
    });
    if (!membership) throw new ForbiddenException("An organisation administrator is required.");
    return organisation;
  }

  async lifecycleReport(slug: string, actor: AuthenticatedUser) {
    const organisation = await this.organisation(slug, actor);
    const since = new Date(Date.now() - 90 * 86400000);
    const schools = await this.prisma.school.findMany({ where: { organisationId: organisation.id },
      select: { id: true, name: true, slug: true }, orderBy: { name: "asc" } });
    const ids = schools.map(s => s.id);
    const [transfers, discipline, placements, external] = await Promise.all([
      this.prisma.schoolTransfer.groupBy({ by: ["sourceSchoolId", "status"], where: { organisationId: organisation.id, createdAt: { gte: since } }, _count: { _all: true } }),
      this.prisma.studentDiscipline.groupBy({ by: ["schoolId", "kind"], where: { schoolId: { in: ids }, suspendedAt: { gte: since } }, _count: { _all: true } }),
      this.prisma.teacherPlacement.groupBy({ by: ["schoolId", "status"], where: { schoolId: { in: ids }, createdAt: { gte: since } }, _count: { _all: true } }),
      this.prisma.externalStudentTransfer.groupBy({ by: ["schoolId", "status"], where: { schoolId: { in: ids }, createdAt: { gte: since } }, _count: { _all: true } }),
    ]);
    return { since: since.toISOString(), generatedAt: new Date().toISOString(), schools: schools.map(school => ({
      ...school,
      transfers: transfers.filter(t => t.sourceSchoolId === school.id).reduce((n, t) => n + t._count._all, 0),
      acceptedTransfers: transfers.filter(t => t.sourceSchoolId === school.id && t.status === "ACCEPTED").reduce((n, t) => n + t._count._all, 0),
      discipline: discipline.filter(d => d.schoolId === school.id).reduce((n, d) => n + d._count._all, 0),
      placements: placements.filter(p => p.schoolId === school.id).reduce((n, p) => n + p._count._all, 0),
      externalTransfers: external.filter(t => t.schoolId === school.id).reduce((n, t) => n + t._count._all, 0),
      completedExternal: external.filter(t => t.schoolId === school.id && t.status === "COMPLETED").reduce((n, t) => n + t._count._all, 0),
    })) };
  }

  async options(slug: string, actor: AuthenticatedUser) {
    const organisation = await this.organisation(slug, actor);
    const [students, teachers] = await Promise.all([
      this.prisma.student.findMany({
        where: { school: { organisationId: organisation.id, status: SchoolStatus.ACTIVE }, enrollments: { some: { status: EnrollmentStatus.ACTIVE } } },
        select: { id: true, firstName: true, lastName: true, schoolId: true },
        orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
      }),
      this.prisma.schoolMembership.findMany({
        where: { role: SchoolMembershipRole.TEACHER, status: SchoolMembershipStatus.ACTIVE, school: { organisationId: organisation.id, status: SchoolStatus.ACTIVE } },
        select: { id: true, email: true, schoolId: true },
        orderBy: { email: "asc" },
      }),
    ]);
    return { students, teachers };
  }

  async list(slug: string, actor: AuthenticatedUser) {
    const organisation = await this.organisation(slug, actor);
    return this.prisma.schoolTransfer.findMany({ where: { organisationId: organisation.id }, include: transferInclude, orderBy: { createdAt: "desc" }, take: 100 });
  }

  async schoolHistory(slug: string, actor: AuthenticatedUser) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, actor);
    return this.prisma.schoolTransfer.findMany({
      where: { OR: [{ sourceSchoolId: school.id }, { targetSchoolId: school.id }] },
      include: transferInclude, orderBy: { createdAt: "desc" }, take: 100,
    });
  }

  async incoming(slug: string, actor: AuthenticatedUser) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, actor);
    return this.prisma.schoolTransfer.findMany({ where: { targetSchoolId: school.id, status: SchoolTransferStatus.PENDING }, include: transferInclude, orderBy: { createdAt: "asc" } });
  }

  async create(slug: string, actor: AuthenticatedUser, input: CreateSchoolTransferDto) {
    const organisation = await this.organisation(slug, actor);
    return this.createForOrganisation(organisation, actor, input);
  }

  async schoolOptions(slug: string, actor: AuthenticatedUser) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, actor);
    const destinations = await this.prisma.school.findMany({
      where: { organisationId: school.organisationId, status: SchoolStatus.ACTIVE, id: { not: school.id } },
      select: { id: true, name: true, classArms: { select: { id: true, name: true, grade: { select: { name: true } },
        campus: { select: { name: true } }, academicYear: { select: { name: true } } } } },
      orderBy: { name: "asc" },
    });
    const outgoing = await this.prisma.schoolTransfer.findMany({ where: { sourceSchoolId: school.id }, include: transferInclude, orderBy: { createdAt: "desc" }, take: 100 });
    return { destinations, outgoing };
  }

  async createFromSchool(slug: string, actor: AuthenticatedUser, input: CreateSchoolTransferDto) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, actor);
    if (input.sourceSchoolId !== school.id) throw new ForbiddenException("Choose this school as the source.");
    return this.createForOrganisation({ id: school.organisationId }, actor, input);
  }

  async cancelFromSchool(slug: string, actor: AuthenticatedUser, id: string) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, actor);
    return this.closeRequest(id, { sourceSchoolId: school.id }, actor, SchoolTransferStatus.CANCELLED, "Cancelled by source school.", true);
  }

  async notifyGuardians(slug: string, actor: AuthenticatedUser, id: string) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, actor);
    const result = await this.prisma.$transaction(async (tx) => {
      const transfer = await tx.schoolTransfer.findFirst({ where: { id, sourceSchoolId: school.id, kind: "STUDENT",
        status: SchoolTransferStatus.PENDING, guardianNotifiedAt: null }, include: { targetSchool: { select: { name: true } } } });
      if (!transfer?.sourceStudentId || !transfer.effectiveAt) throw new ConflictException("This proposal cannot be notified.");
      const count = await tx.guardianRelationship.count({ where: { schoolId: school.id, studentId: transfer.sourceStudentId,
        status: "ACTIVE", permissions: { path: ["communication"], equals: true }, guardianMembership: { status: "ACTIVE", role: "PARENT" } } });
      if (!count) throw new ConflictException("Link a guardian with school communication enabled first.");
      await publishStudentFamilyUpdate(tx, { schoolId: school.id, studentId: transfer.sourceStudentId,
        kind: "SCHOOL_TRANSFER_PROPOSED", title: "School transfer proposed",
        message: `A transfer to ${transfer.targetSchool.name} is proposed for ${transfer.effectiveAt.toISOString().slice(0, 10)}. Contact the school with questions.` });
      await tx.schoolTransfer.update({ where: { id }, data: { guardianNotifiedAt: new Date() } });
      await this.audit(tx, actor, id, "school.transfer.family_notified", { schoolId: school.id });
      return { id, notified: count };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    await this.emails.dispatch().catch(() => undefined);
    return result;
  }

  private async createForOrganisation(organisation: { id: string }, actor: AuthenticatedUser, input: CreateSchoolTransferDto) {
    if (!input.sourceAgreementAccepted) throw new BadRequestException("Confirm the source transfer agreement.");
    const reason = input.reason.trim();
    if (reason.length < 8) throw new BadRequestException("Provide a reason of at least 8 characters.");
    const effectiveAt = new Date(input.effectiveAt);
    const today = new Date(); today.setUTCHours(0, 0, 0, 0);
    if (!Number.isFinite(+effectiveAt) || +effectiveAt < +today ||
        effectiveAt.getUTCHours() !== 0 || effectiveAt.getUTCMinutes() !== 0 || effectiveAt.getUTCSeconds() !== 0 || effectiveAt.getUTCMilliseconds() !== 0)
      throw new BadRequestException("Choose today or a future effective date at UTC midnight.");
    const agreementTerms = input.agreementTerms.trim();
    if (agreementTerms.length < 20) throw new BadRequestException("Provide transfer agreement terms of at least 20 characters.");
    if (input.sourceSchoolId === input.targetSchoolId) throw new BadRequestException("Choose two different schools.");
    const schools = await this.prisma.school.count({
      where: { id: { in: [input.sourceSchoolId, input.targetSchoolId] }, organisationId: organisation.id, status: SchoolStatus.ACTIVE },
    });
    if (schools !== 2) throw new BadRequestException("Both schools must be active in this organisation.");
    if (input.kind === SchoolTransferKind.STUDENT) {
      if (!input.sourceStudentId || input.sourceTeacherMembershipId) throw new BadRequestException("Choose a student.");
      const [student, targetClass] = await Promise.all([
        this.prisma.student.findFirst({ where: { id: input.sourceStudentId, schoolId: input.sourceSchoolId, enrollments: { some: { status: EnrollmentStatus.ACTIVE } } }, select: { id: true } }),
        input.targetClassArmId ? this.prisma.classArm.findFirst({ where: { id: input.targetClassArmId, schoolId: input.targetSchoolId }, select: { id: true } }) : Promise.resolve(null),
      ]);
      if (!student || (input.targetClassArmId && !targetClass)) throw new BadRequestException("Choose an enrolled student and a valid destination class if specified.");
    } else {
      if (!input.sourceTeacherMembershipId || input.sourceStudentId || input.targetClassArmId) throw new BadRequestException("Choose a teacher.");
      const teacher = await this.prisma.schoolMembership.findFirst({ where: { id: input.sourceTeacherMembershipId, schoolId: input.sourceSchoolId, role: SchoolMembershipRole.TEACHER, status: SchoolMembershipStatus.ACTIVE }, select: { id: true } });
      if (!teacher) throw new BadRequestException("Choose an active teacher in the source school.");
    }
    try {
      const result = await this.prisma.$transaction(async (tx) => {
        const pending = await tx.schoolTransfer.findFirst({ where: {
          OR: [{ status: SchoolTransferStatus.PENDING }, { status: SchoolTransferStatus.ACCEPTED, executedAt: null }],
          ...(input.kind === SchoolTransferKind.STUDENT ? { sourceStudentId: input.sourceStudentId } : { sourceTeacherMembershipId: input.sourceTeacherMembershipId }),
        }, select: { id: true } });
        if (pending) throw new ConflictException("A transfer is already pending for this person.");
        const transfer = await tx.schoolTransfer.create({ data: { kind: input.kind, sourceSchoolId: input.sourceSchoolId, targetSchoolId: input.targetSchoolId,
          sourceStudentId: input.sourceStudentId, sourceTeacherMembershipId: input.sourceTeacherMembershipId,
          targetClassArmId: input.targetClassArmId, effectiveAt, agreementTerms, reason, organisationId: organisation.id,
          requestedByAuthId: actor.id, sourceAgreedAt: new Date(), sourceAgreedByAuthId: actor.id }, include: transferInclude });
        if (input.kind === SchoolTransferKind.STUDENT && input.sourceStudentId) {
          const guardians = await tx.guardianRelationship.count({ where: { schoolId: input.sourceSchoolId,
            studentId: input.sourceStudentId, status: "ACTIVE", permissions: { path: ["communication"], equals: true },
            guardianMembership: { status: "ACTIVE", role: "PARENT" } } });
          if (guardians) {
            await publishStudentFamilyUpdate(tx, { schoolId: input.sourceSchoolId, studentId: input.sourceStudentId,
              kind: "SCHOOL_TRANSFER_PROPOSED", title: "School transfer proposed",
              message: `A transfer to ${transfer.targetSchool.name} is proposed for ${effectiveAt.toISOString().slice(0, 10)}. The receiving school has not yet accepted it. Contact the school with questions.` });
            const notifiedAt = new Date();
            await tx.schoolTransfer.update({ where: { id: transfer.id }, data: { guardianNotifiedAt: notifiedAt } });
            transfer.guardianNotifiedAt = notifiedAt;
          }
        }
        await this.audit(tx, actor, transfer.id, "school.transfer.requested", { organisationId: organisation.id });
        return transfer;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      await this.emails.dispatch().catch(() => undefined);
      return result;
    } catch (error) { this.translateConflict(error); }
  }

  async cancel(slug: string, actor: AuthenticatedUser, id: string) {
    const organisation = await this.organisation(slug, actor);
    return this.closeRequest(id, { organisationId: organisation.id }, actor, SchoolTransferStatus.CANCELLED, "Cancelled by organisation administrator.", true);
  }

  async review(slug: string, actor: AuthenticatedUser, id: string, accept: boolean, note: string, agreementAccepted = false, targetClassArmId?: string) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, actor);
    if (note.trim().length < 8) throw new BadRequestException("Provide a review note of at least 8 characters.");
    if (!accept) return this.closeRequest(id, { targetSchoolId: school.id }, actor, SchoolTransferStatus.REJECTED, note.trim());
    if (!agreementAccepted) throw new BadRequestException("Accept the transfer agreement before approving.");
    try {
      const result = await this.prisma.$transaction(async (tx) => {
        const transfer = await tx.schoolTransfer.findFirst({ where: { id, targetSchoolId: school.id, status: SchoolTransferStatus.PENDING } });
        if (!transfer) throw new ConflictException("This transfer is no longer pending.");
        if (!transfer.effectiveAt || !transfer.agreementTerms || !transfer.sourceAgreedAt ||
            (transfer.kind === "STUDENT" && !transfer.guardianNotifiedAt))
          throw new ConflictException("This legacy request needs a new agreement and family notice. Cancel and resubmit it.");
        if (transfer.kind === "STUDENT") {
          const classId = targetClassArmId ?? transfer.targetClassArmId;
          const targetClass = classId ? await tx.classArm.findFirst({ where: { id: classId, schoolId: school.id }, select: { id: true } }) : null;
          if (!targetClass) throw new BadRequestException("Assign a class in the receiving school before approval.");
          await tx.schoolTransfer.update({ where: { id }, data: { targetClassArmId: targetClass.id } });
        } else if (targetClassArmId) throw new BadRequestException("Teacher transfers do not have a student class.");
        const schools = await tx.school.count({ where: { id: { in: [transfer.sourceSchoolId, transfer.targetSchoolId] },
          organisationId: transfer.organisationId, status: SchoolStatus.ACTIVE } });
        if (schools !== 2) throw new ConflictException("Both schools must still be active in the same organisation.");
        const now = new Date();
        const today = new Date(now); today.setUTCHours(0, 0, 0, 0);
        if (transfer.effectiveAt < today) throw new ConflictException("The effective date has passed. Cancel and submit a new proposal.");
        const updated = await tx.schoolTransfer.updateMany({
          where: { id, status: SchoolTransferStatus.PENDING },
          data: { status: SchoolTransferStatus.ACCEPTED, reviewedByAuthId: actor.id, reviewedAt: now,
            agreementAcceptedAt: now, reviewNote: note.trim() },
        });
        if (!updated.count) throw new ConflictException("This transfer has already been reviewed.");
        await this.audit(tx, actor, id, "school.transfer.approved", { effectiveAt: transfer.effectiveAt.toISOString(), agreementAccepted: true });
        if (transfer.kind === "STUDENT" && transfer.sourceStudentId && transfer.effectiveAt > now) {
          await publishStudentFamilyUpdate(tx, { schoolId: transfer.sourceSchoolId, studentId: transfer.sourceStudentId,
            kind: "SCHOOL_TRANSFER_APPROVED", title: "School transfer approved",
            message: `The receiving school approved the transfer for ${transfer.effectiveAt.toISOString().slice(0, 10)}. Contact the school for details.` });
        }
        if (transfer.effectiveAt <= now) {
          const destinationPersonId = await this.execute(tx, id, actor);
          return { id, status: SchoolTransferStatus.ACCEPTED, destinationPersonId, scheduled: false };
        }
        return { id, status: SchoolTransferStatus.ACCEPTED, scheduled: true };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      await this.emails.dispatch().catch(() => undefined);
      return result;
    } catch (error) { this.translateConflict(error); }
  }

  private async execute(tx: Prisma.TransactionClient, id: string, actor: AuthenticatedUser) {
    const transfer = await tx.schoolTransfer.findFirst({
      where: { id, status: SchoolTransferStatus.ACCEPTED, executedAt: null, effectiveAt: { lte: new Date() } },
      include: { sourceSchool: true, targetSchool: true },
    });
    if (!transfer) throw new ConflictException("This transfer is not due or has already completed.");
    if (transfer.sourceSchool.status !== SchoolStatus.ACTIVE || transfer.targetSchool.status !== SchoolStatus.ACTIVE ||
        transfer.sourceSchool.organisationId !== transfer.organisationId || transfer.targetSchool.organisationId !== transfer.organisationId)
      throw new ConflictException("Both schools must still be active in the same organisation.");
    const destinationPersonId = transfer.kind === SchoolTransferKind.STUDENT
      ? await this.moveStudent(tx, transfer, actor) : await this.moveTeacher(tx, transfer, actor);
    const changed = await tx.schoolTransfer.updateMany({ where: { id, status: SchoolTransferStatus.ACCEPTED, executedAt: null },
      data: { destinationPersonId, executedAt: new Date(), executionError: null } });
    if (!changed.count) throw new ConflictException("This transfer has already completed.");
    if (transfer.kind === SchoolTransferKind.STUDENT) {
      await publishStudentFamilyUpdate(tx, { schoolId: transfer.targetSchoolId, studentId: destinationPersonId,
        kind: "SCHOOL_TRANSFER", title: "School transfer completed",
        message: `The student has transferred from ${transfer.sourceSchool.name} to ${transfer.targetSchool.name}.` });
    } else if (transfer.sourceTeacherMembershipId) {
      const teacher = await tx.schoolMembership.findUnique({ where: { id: transfer.sourceTeacherMembershipId }, select: { email: true } });
      if (teacher) await tx.notificationEmail.create({ data: {
        deduplicationKey: `transfer:${id}:${teacher.email.toLowerCase()}`, recipient: teacher.email,
        subject: "SmartSchools transfer completed",
        body: `A school transfer from ${transfer.sourceSchool.name} to ${transfer.targetSchool.name} has been completed. Contact your school administrator for details.`,
      } });
    }
    await this.audit(tx, actor, id, "school.transfer.executed", { sourceSchoolId: transfer.sourceSchoolId, targetSchoolId: transfer.targetSchoolId, destinationPersonId });
    return destinationPersonId;
  }

  async executeDue() {
    const due = await this.prisma.schoolTransfer.findMany({ where: {
      status: SchoolTransferStatus.ACCEPTED, executedAt: null, effectiveAt: { lte: new Date() },
      reviewedByAuthId: { not: null }, agreementAcceptedAt: { not: null },
    }, select: { id: true, reviewedByAuthId: true }, take: 100 });
    let completed = 0;
    for (const item of due) {
      if (!item.reviewedByAuthId) continue;
      try {
        await this.prisma.$transaction((tx) => this.execute(tx, item.id, {
          id: item.reviewedByAuthId!, email: null, emailConfirmedAt: null,
        }), { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
        completed++;
      } catch (error) {
        const message = error instanceof ConflictException ? error.message : "Execution failed. Retry or review the transfer.";
        await this.prisma.schoolTransfer.updateMany({ where: { id: item.id, status: SchoolTransferStatus.ACCEPTED, executedAt: null }, data: { executionError: message } });
      }
    }
    if (completed) await this.emails.dispatch().catch(() => undefined);
    return { completed, examined: due.length };
  }

  private async moveTeacher(tx: Prisma.TransactionClient, transfer: { sourceTeacherMembershipId: string | null; sourceSchoolId: string; targetSchoolId: string }, actor: AuthenticatedUser) {
    const teacher = await tx.schoolMembership.findFirst({
      where: { id: transfer.sourceTeacherMembershipId ?? "", schoolId: transfer.sourceSchoolId, role: SchoolMembershipRole.TEACHER, status: SchoolMembershipStatus.ACTIVE },
    });
    if (!teacher) throw new ConflictException("The source teacher is no longer active.");
    if (!teacher.authUserId) throw new ConflictException("The teacher needs an active account before transferring.");
    const existing = await tx.schoolMembership.findFirst({ where: { schoolId: transfer.targetSchoolId, role: SchoolMembershipRole.TEACHER, OR: [{ email: { equals: teacher.email, mode: "insensitive" } }, { authUserId: teacher.authUserId }] } });
    if (existing && (existing.status !== SchoolMembershipStatus.SUSPENDED || existing.authUserId !== teacher.authUserId)) {
      throw new ConflictException("A teacher membership already exists at the destination. Resolve it before transferring.");
    }
    const destination = existing ? await tx.schoolMembership.update({
      where: { id: existing.id }, data: { status: SchoolMembershipStatus.ACTIVE, acceptedAt: new Date(), profileId: teacher.profileId },
    }) : await tx.schoolMembership.create({
      data: {
        schoolId: transfer.targetSchoolId, email: teacher.email, authUserId: teacher.authUserId, profileId: teacher.profileId,
        role: SchoolMembershipRole.TEACHER, status: SchoolMembershipStatus.ACTIVE, acceptedAt: new Date(),
        roleAssignments: { create: { role: { connect: { code: "TEACHER" } } } },
        teacherProfile: { create: { schoolId: transfer.targetSchoolId } },
      },
    });
    const now = new Date();
    await tx.schoolMembership.update({ where: { id: teacher.id }, data: { status: SchoolMembershipStatus.SUSPENDED } });
    await tx.teacherAssignment.updateMany({ where: { teacherMembershipId: teacher.id, status: TeacherAssignmentStatus.ACTIVE }, data: { status: TeacherAssignmentStatus.ENDED, endedAt: now, endedByAuthId: actor.id } });
    await tx.teacherSchoolAccessGrant.updateMany({ where: { teacherMembershipId: teacher.id, revokedAt: null }, data: { revokedAt: now, revokedByAuthId: actor.id, revocationReason: "TEACHER_TRANSFERRED" } });
    return destination.id;
  }

  private async moveStudent(tx: Prisma.TransactionClient, transfer: { sourceStudentId: string | null; sourceSchoolId: string; targetSchoolId: string; targetClassArmId: string | null }, actor: AuthenticatedUser) {
    const [student, targetClass] = await Promise.all([
      tx.student.findFirst({ where: { id: transfer.sourceStudentId ?? "", schoolId: transfer.sourceSchoolId }, include: { loginMembership: true, studentProfile: true, enrollments: { where: { status: EnrollmentStatus.ACTIVE } }, guardianLinks: { where: { status: "ACTIVE" }, include: { guardianMembership: true } } } }),
      tx.classArm.findFirst({ where: { id: transfer.targetClassArmId ?? "", schoolId: transfer.targetSchoolId }, select: { id: true, academicYearId: true } }),
    ]);
    if (!student || !targetClass || student.enrollments.length !== 1) throw new ConflictException("The student needs one active placement and a valid destination class.");
    if (await tx.studentDiscipline.findFirst({ where: { studentId: student.id, kind: "SUSPENSION", reinstatedAt: null } }))
      throw new ConflictException("Reinstate the student before transferring.");
    const now = new Date();
    const returnRecord = await tx.schoolTransfer.findFirst({
      where: { kind: SchoolTransferKind.STUDENT, status: SchoolTransferStatus.ACCEPTED,
        destinationPersonId: student.id, sourceSchoolId: transfer.targetSchoolId },
      orderBy: { reviewedAt: "desc" }, select: { sourceStudentId: true },
    });
    const previous = returnRecord?.sourceStudentId || student.loginId ? await tx.student.findFirst({
      where: { schoolId: transfer.targetSchoolId, ...(returnRecord?.sourceStudentId
        ? { id: returnRecord.sourceStudentId } : { loginId: student.loginId }) },
      include: { loginMembership: true, enrollments: { where: { status: EnrollmentStatus.ACTIVE } } },
    }) : null;
    if (previous && (previous.enrollments.length ||
      Boolean(previous.loginMembership) !== Boolean(student.loginMembership) ||
      (previous.loginMembership && (previous.loginMembership.status !== SchoolMembershipStatus.SUSPENDED ||
      previous.loginMembership.authUserId !== student.loginMembership?.authUserId)))) {
      throw new ConflictException("The previous destination student record needs review before transfer.");
    }
    const destination = previous ? await tx.student.update({
      where: { id: previous.id },
      data: { enrollments: { create: { schoolId: transfer.targetSchoolId, classArmId: targetClass.id, academicYearId: targetClass.academicYearId, startsAt: now } } },
    }) : await tx.student.create({
      data: {
        schoolId: transfer.targetSchoolId, firstName: student.firstName, lastName: student.lastName, loginId: student.loginId,
        studentProfile: { create: { profileId: student.studentProfile?.profileId } },
        enrollments: { create: { schoolId: transfer.targetSchoolId, classArmId: targetClass.id, academicYearId: targetClass.academicYearId, startsAt: now } },
      },
    });
    if (student.loginMembership) {
      const login = student.loginMembership;
      if (previous?.loginMembership) {
        await tx.schoolMembership.update({
          where: { id: previous.loginMembership.id },
          data: { status: login.status, profileId: login.profileId, needsPasswordChange: login.needsPasswordChange, acceptedAt: now },
        });
      } else await tx.schoolMembership.create({
        data: { schoolId: transfer.targetSchoolId, studentId: destination.id, email: login.email, authUserId: login.authUserId, profileId: login.profileId, status: login.status, acceptedAt: login.acceptedAt, needsPasswordChange: login.needsPasswordChange, role: SchoolMembershipRole.STUDENT, roleAssignments: { create: { role: { connect: { code: "STUDENT" } } } } },
      });
      await tx.schoolMembership.update({ where: { id: login.id }, data: { status: SchoolMembershipStatus.SUSPENDED } });
    }
    for (const link of student.guardianLinks) {
      const guardian = link.guardianMembership;
      if (guardian.status !== SchoolMembershipStatus.ACTIVE) continue;
      let targetGuardian = await tx.schoolMembership.findUnique({ where: { schoolId_email_role: { schoolId: transfer.targetSchoolId, email: guardian.email, role: SchoolMembershipRole.PARENT } } });
      if (targetGuardian && targetGuardian.status !== SchoolMembershipStatus.ACTIVE) throw new ConflictException("A destination guardian membership needs review before transfer.");
      if (!targetGuardian) {
        targetGuardian = await tx.schoolMembership.create({
          data: { schoolId: transfer.targetSchoolId, email: guardian.email, authUserId: guardian.authUserId, profileId: guardian.profileId, status: SchoolMembershipStatus.ACTIVE, acceptedAt: now, role: SchoolMembershipRole.PARENT, roleAssignments: { create: { role: { connect: { code: "PARENT" } } } } },
        });
      }
      const previousLink = await tx.guardianRelationship.findFirst({ where: { studentId: destination.id, guardianMembershipId: targetGuardian.id } });
      if (previousLink && (previousLink.status !== "REVOKED" || previousLink.revocationReason !== "STUDENT_TRANSFERRED")) {
        throw new ConflictException("A previous guardian relationship needs review before transfer.");
      }
      if (previousLink) {
        await tx.guardianRelationship.update({ where: { id: previousLink.id }, data: {
          status: "ACTIVE", revokedAt: null, revokedByAuthId: null, revocationReason: null,
          relationship: link.relationship, permissions: link.permissions ?? Prisma.JsonNull, profileId: link.profileId,
        } });
      } else await tx.guardianRelationship.create({ data: { schoolId: transfer.targetSchoolId, studentId: destination.id, guardianMembershipId: targetGuardian.id, profileId: link.profileId, relationship: link.relationship, permissions: link.permissions ?? Prisma.JsonNull, status: "ACTIVE" } });
      await tx.guardianRelationship.update({ where: { id: link.id }, data: { status: "REVOKED", revokedAt: now, revokedByAuthId: actor.id, revocationReason: "STUDENT_TRANSFERRED" } });
    }
    await tx.studentEnrollment.update({ where: { id: student.enrollments[0].id }, data: { status: EnrollmentStatus.ENDED, endsAt: now, endedByAuthId: actor.id, transferReason: "Transferred to another school" } });
    return destination.id;
  }

  private async closeRequest(id: string, scope: Prisma.SchoolTransferWhereInput, actor: AuthenticatedUser, status: SchoolTransferStatus, note: string, allowScheduled = false) {
    const result = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.schoolTransfer.updateMany({ where: { id, ...scope, ...(allowScheduled ? { OR: [{ status: SchoolTransferStatus.PENDING }, { status: SchoolTransferStatus.ACCEPTED, executedAt: null }] } : { status: SchoolTransferStatus.PENDING }) }, data: status === SchoolTransferStatus.CANCELLED
        ? { status, cancelledAt: new Date(), cancelledByAuthId: actor.id, cancellationReason: note }
        : { status, reviewNote: note, reviewedAt: new Date(), reviewedByAuthId: actor.id } });
      if (updated.count !== 1) throw new ConflictException("This transfer is no longer pending.");
      const transfer = await tx.schoolTransfer.findUnique({ where: { id } });
      if (transfer?.kind === "STUDENT" && transfer.sourceStudentId && transfer.guardianNotifiedAt) {
        await publishStudentFamilyUpdate(tx, { schoolId: transfer.sourceSchoolId, studentId: transfer.sourceStudentId,
          kind: "SCHOOL_TRANSFER_CANCELLED", title: "School transfer will not proceed",
          message: "The proposed school transfer was cancelled or declined. Contact the school for details." });
      }
      await this.audit(tx, actor, id, `school.transfer.${status.toLowerCase()}`, { note });
      return { id, status };
    });
    await this.emails.dispatch().catch(() => undefined);
    return result;
  }

  private async audit(tx: Prisma.TransactionClient, actor: AuthenticatedUser, id: string, action: string, details: Prisma.InputJsonValue) {
    await tx.auditEvent.create({ data: { actorAuthId: actor.id, actorEmail: actor.email, action, entityType: "school_transfer", entityId: id, details } });
  }

  private translateConflict(error: unknown): never {
    if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2034", "P2002"].includes(error.code)) {
      throw new ConflictException("The transfer or destination record changed. Refresh and try again.");
    }
    throw error;
  }
}
