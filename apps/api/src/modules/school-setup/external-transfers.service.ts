import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { EnrollmentStatus, Prisma, SchoolMembershipStatus, SchoolStatus } from "@prisma/client";
import type { AuthenticatedUser } from "../../auth/authenticated-user";
import { PrismaService } from "../../database/prisma.service";
import { authorizeSchoolAdmin } from "../schools/authorize-school-admin";
import { publishStudentFamilyUpdate } from "./student-family-updates";
import type { RequestExternalTransferDto } from "./external-transfers.dto";

@Injectable()
export class ExternalTransfersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(slug: string, actor: AuthenticatedUser) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, actor);
    return this.prisma.externalStudentTransfer.findMany({ where: { schoolId: school.id },
      select: { id: true, destinationName: true, status: true, createdAt: true, completedAt: true, decisionNote: true, targetClassArmId: true,
        student: { select: { id: true, firstName: true, lastName: true } } }, orderBy: { createdAt: "desc" }, take: 200 });
  }

  async request(slug: string, actor: AuthenticatedUser, input: RequestExternalTransferDto) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, actor);
    if (input.reason.trim().length < 8) throw new BadRequestException("Enter a transfer reason.");
    return this.prisma.$transaction(async tx => {
      const student = await tx.student.findFirst({ where: { id: input.studentId, schoolId: school.id,
        enrollments: { some: { status: EnrollmentStatus.ACTIVE } } }, select: { id: true } });
      if (!student) throw new NotFoundException("Enrolled student not found.");
      const destination = await tx.school.findFirst({ where: { id: input.destinationSchoolId, organisationId: { not: school.organisationId },
        status: SchoolStatus.ACTIVE, discoverable: true }, select: { id: true, name: true } });
      if (!destination) throw new BadRequestException("Choose an active SmartSchools school in another organisation.");
      if (await tx.externalStudentTransfer.findFirst({ where: { schoolId: school.id, studentId: student.id, status: { in: ["PENDING", "ACCEPTED"] } } }) ||
          await tx.schoolTransfer.findFirst({ where: { sourceSchoolId: school.id, sourceStudentId: student.id, status: "PENDING" } }))
        throw new ConflictException("This student already has a pending transfer.");
      const record = await tx.externalStudentTransfer.create({ data: { schoolId: school.id, studentId: student.id,
        destinationSchoolId: destination.id, destinationName: destination.name,
        reason: input.reason.trim(), requestedByAuthId: actor.id } });
      await publishStudentFamilyUpdate(tx, { schoolId: school.id, studentId: student.id, kind: "EXTERNAL_TRANSFER", externalTransferId: record.id,
        title: "External transfer proposed", message: `A transfer to ${record.destinationName} has been proposed. Contact the school to discuss the release of academic records.` });
      await tx.auditEvent.create({ data: { actorAuthId: actor.id, actorEmail: actor.email, action: "external.transfer.requested",
        entityType: "external_transfer", entityId: record.id, details: { schoolId: school.id, studentId: student.id } } });
      return record;
    }, { isolationLevel: "Serializable" }).catch(error => {
      if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2034", "P2002"].includes(error.code)) throw new ConflictException("The transfer or destination membership changed. Refresh and retry.");
      throw error;
    });
  }

  async getPolicy(slug: string, actor: AuthenticatedUser) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, actor);
    return this.prisma.school.findUniqueOrThrow({ where: { id: school.id }, select: { requireExternalTransferAcknowledgement: true } });
  }

  async setPolicy(slug: string, actor: AuthenticatedUser, required: boolean) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, actor);
    return this.prisma.$transaction(async tx => {
      const result = await tx.school.update({ where: { id: school.id }, data: { requireExternalTransferAcknowledgement: required },
        select: { requireExternalTransferAcknowledgement: true } });
      await tx.auditEvent.create({ data: { actorAuthId: actor.id, actorEmail: actor.email, action: "external.transfer.policy.updated",
        entityType: "school", entityId: school.id, details: { requireAcknowledgement: required } } });
      return result;
    });
  }

  async options(slug: string, actor: AuthenticatedUser, search: string) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, actor);
    return this.prisma.school.findMany({ where: { organisationId: { not: school.organisationId }, status: "ACTIVE", discoverable: true,
      ...(search.trim() ? { name: { contains: search.trim().slice(0, 100), mode: "insensitive" } } : {}) },
      select: { id: true, name: true, slug: true, location: true }, orderBy: { name: "asc" }, take: 100 });
  }

  async incoming(slug: string, actor: AuthenticatedUser) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, actor);
    return this.prisma.externalStudentTransfer.findMany({ where: { destinationSchoolId: school.id },
      select: { id: true, status: true, createdAt: true, targetClassArmId: true,
        school: { select: { name: true } }, student: { select: { firstName: true, lastName: true } } },
      orderBy: { createdAt: "desc" }, take: 200 });
  }

  async accept(slug: string, actor: AuthenticatedUser, id: string, classArmId: string, note: string) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, actor);
    if (note.trim().length < 8) throw new BadRequestException("Enter an acceptance note.");
    return this.prisma.$transaction(async tx => {
      const arm = await tx.classArm.findFirst({ where: { id: classArmId, schoolId: school.id,
        academicYear: { status: "ACTIVE" } }, select: { id: true } });
      if (!arm) throw new BadRequestException("Choose an active class at this school.");
      const changed = await tx.externalStudentTransfer.updateMany({ where: { id, destinationSchoolId: school.id, status: "PENDING" },
        data: { status: "ACCEPTED", targetClassArmId: arm.id, acceptedAt: new Date(), acceptedByAuthId: actor.id } });
      if (!changed.count) throw new ConflictException("Transfer is unavailable or already reviewed.");
      await tx.auditEvent.create({ data: { actorAuthId: actor.id, actorEmail: actor.email, action: "external.transfer.accepted",
        entityType: "external_transfer", entityId: id, details: { schoolId: school.id, classArmId, note: note.trim() } } });
      return { id, status: "ACCEPTED" };
    });
  }

  async reject(slug: string, actor: AuthenticatedUser, id: string, note: string) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, actor);
    if (note.trim().length < 8) throw new BadRequestException("Enter a rejection reason.");
    return this.prisma.$transaction(async tx => {
      const changed = await tx.externalStudentTransfer.updateMany({ where: { id, destinationSchoolId: school.id, status: "PENDING" },
        data: { status: "CANCELLED", cancelledAt: new Date(), decidedByAuthId: actor.id, decisionNote: note.trim() } });
      if (!changed.count) throw new ConflictException("Transfer is unavailable or already reviewed.");
      await tx.auditEvent.create({ data: { actorAuthId: actor.id, actorEmail: actor.email, action: "external.transfer.rejected",
        entityType: "external_transfer", entityId: id, details: { schoolId: school.id, note: note.trim() } } });
      return { id, status: "CANCELLED" };
    });
  }

  async report(slug: string, actor: AuthenticatedUser, studentId: string) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, actor);
    return this.buildReport(this.prisma, school.id, studentId);
  }

  private async buildReport(db: Prisma.TransactionClient, schoolId: string, studentId: string) {
    const student = await db.student.findFirst({ where: { id: studentId, schoolId }, select: {
      id: true, firstName: true, lastName: true, studentNumber: true,
      school: { select: { name: true, schoolCode: true } },
      enrollments: { where: { schoolId }, orderBy: { startsAt: "asc" }, select: {
        status: true, startsAt: true, endsAt: true, academicYear: { select: { name: true } },
        classArm: { select: { name: true, grade: { select: { name: true } }, campus: { select: { name: true } } } },
      } },
      attendanceMarks: { where: { session: { schoolId } }, orderBy: { session: { date: "asc" } }, select: {
        status: true, session: { select: { date: true, kind: true, period: true,
          subjectOffering: { select: { subject: { select: { name: true } } } } } },
      } },
    } });
    if (!student) throw new NotFoundException("Student not found.");
    return { format: "smartschools-academic-record-v1", generatedAt: new Date().toISOString(),
      school: student.school, student: { firstName: student.firstName, lastName: student.lastName, studentNumber: student.studentNumber },
      enrollments: student.enrollments, attendance: student.attendanceMarks.map(mark => ({
        date: mark.session.date, kind: mark.session.kind, period: mark.session.period,
        subject: mark.session.subjectOffering?.subject.name ?? null, status: mark.status,
      })), limitations: ["Grades, assessment results and report cards are not yet included."] };
  }

  async complete(slug: string, actor: AuthenticatedUser, id: string, note: string) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, actor);
    if (note.trim().length < 8) throw new BadRequestException("Record the release approval and decision.");
    return this.prisma.$transaction(async tx => {
      const record = await tx.externalStudentTransfer.findFirst({ where: { id, schoolId: school.id, status: "ACCEPTED" } });
      if (!record) throw new ConflictException("Transfer is unavailable or already decided.");
      const policy = await tx.school.findUniqueOrThrow({ where: { id: school.id }, select: { requireExternalTransferAcknowledgement: true } });
      if (policy.requireExternalTransferAcknowledgement) {
        const links = await tx.guardianRelationship.findMany({ where: { schoolId: school.id, studentId: record.studentId,
          status: "ACTIVE", guardianMembership: { status: "ACTIVE", role: "PARENT" }, permissions: { path: ["communication"], equals: true } },
          select: { guardianMembership: { select: { authUserId: true } } } });
        const guardians = links.flatMap(l => l.guardianMembership.authUserId ? [l.guardianMembership.authUserId] : []);
        const receipt = await tx.familyMessageReceipt.findFirst({ where: { guardianAuthId: { in: guardians }, acknowledgedAt: { not: null },
          update: { externalTransferId: record.id, schoolId: school.id } } });
        if (!receipt) throw new ConflictException("The school policy requires a guardian to acknowledge the proposal first.");
      }
      const enrollments = await tx.studentEnrollment.findMany({ where: { schoolId: school.id, studentId: record.studentId, status: EnrollmentStatus.ACTIVE }, select: { id: true } });
      if (!enrollments.length) throw new ConflictException("The student no longer has an active enrolment.");
      if (await tx.studentDiscipline.findFirst({ where: { schoolId: school.id, studentId: record.studentId, kind: "SUSPENSION", reinstatedAt: null,
        OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }] } })) throw new ConflictException("Reinstate the student before completing the transfer.");
      const arm = await tx.classArm.findFirst({ where: { id: record.targetClassArmId ?? "", schoolId: record.destinationSchoolId,
        academicYear: { status: "ACTIVE" }, school: { status: "ACTIVE" } }, select: { id: true, academicYearId: true } });
      if (!arm) throw new ConflictException("The receiving class is no longer available.");
      const student = await tx.student.findFirst({ where: { id: record.studentId, schoolId: school.id },
        include: { loginMembership: true } });
      if (!student) throw new ConflictException("Student is unavailable.");
      if (student.loginMembership?.authUserId && await tx.schoolMembership.findFirst({ where: {
        schoolId: record.destinationSchoolId, authUserId: student.loginMembership.authUserId, role: "STUDENT" } }))
        throw new ConflictException("The student already has a destination membership. Review it before transferring.");
      const report = await this.buildReport(tx, school.id, record.studentId);
      const destination = await tx.student.create({ data: { schoolId: record.destinationSchoolId,
        firstName: student.firstName, lastName: student.lastName,
        enrollments: { create: { schoolId: record.destinationSchoolId, classArmId: arm.id, academicYearId: arm.academicYearId } } } });
      if (student.loginMembership) {
        const login = student.loginMembership;
        await tx.schoolMembership.create({ data: { schoolId: record.destinationSchoolId, studentId: destination.id,
          email: login.email, authUserId: login.authUserId, profileId: login.profileId, status: login.status,
          needsPasswordChange: login.needsPasswordChange, acceptedAt: login.acceptedAt, role: "STUDENT",
          roleAssignments: { create: { role: { connect: { code: "STUDENT" } } } } } });
      }
      const now = new Date();
      const changed = await tx.externalStudentTransfer.updateMany({ where: { id, status: "ACCEPTED" }, data: {
        destinationStudentId: destination.id, status: "COMPLETED", completedAt: now, decidedByAuthId: actor.id, decisionNote: note.trim(),
        report: JSON.parse(JSON.stringify(report)) as Prisma.InputJsonValue,
      } });
      if (!changed.count) throw new ConflictException("Transfer was already decided.");
      await tx.studentEnrollment.updateMany({ where: { id: { in: enrollments.map(e => e.id) }, status: EnrollmentStatus.ACTIVE },
        data: { status: EnrollmentStatus.ENDED, endsAt: now, endedByAuthId: actor.id, transferReason: "External school transfer" } });
      await tx.schoolMembership.updateMany({ where: { schoolId: school.id, studentId: record.studentId, role: "STUDENT" },
        data: { status: SchoolMembershipStatus.SUSPENDED } });
      await publishStudentFamilyUpdate(tx, { schoolId: school.id, studentId: record.studentId, kind: "EXTERNAL_TRANSFER",
        title: "External transfer completed", message: `The school recorded the transfer to ${record.destinationName}. Contact the school for your academic record.` });
      await tx.auditEvent.create({ data: { actorAuthId: actor.id, actorEmail: actor.email, action: "external.transfer.completed",
        entityType: "external_transfer", entityId: id, details: { schoolId: school.id, studentId: record.studentId, note: note.trim() } } });
      return { id, status: "COMPLETED" };
    }, { isolationLevel: "Serializable" }).catch(error => {
      if (error instanceof Prisma.PrismaClientKnownRequestError && ["P2034", "P2002"].includes(error.code)) throw new ConflictException("The transfer or destination membership changed. Refresh and retry.");
      throw error;
    });
  }

  async cancel(slug: string, actor: AuthenticatedUser, id: string, note: string) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, actor);
    if (note.trim().length < 8) throw new BadRequestException("Enter a cancellation reason.");
    return this.prisma.$transaction(async tx => {
      const changed = await tx.externalStudentTransfer.updateMany({ where: { id, schoolId: school.id, status: { in: ["PENDING", "ACCEPTED"] } },
        data: { status: "CANCELLED", cancelledAt: new Date(), decidedByAuthId: actor.id, decisionNote: note.trim() } });
      if (!changed.count) throw new ConflictException("Transfer is unavailable or already decided.");
      await tx.auditEvent.create({ data: { actorAuthId: actor.id, actorEmail: actor.email, action: "external.transfer.cancelled",
        entityType: "external_transfer", entityId: id, details: { schoolId: school.id, note: note.trim() } } });
      return { id, status: "CANCELLED" };
    });
  }

  async savedReport(slug: string, actor: AuthenticatedUser, id: string) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, actor);
    const record = await this.prisma.externalStudentTransfer.findFirst({ where: { id, OR: [{ schoolId: school.id }, { destinationSchoolId: school.id }], status: "COMPLETED" }, select: { report: true } });
    if (!record?.report) throw new NotFoundException("Completed transfer report not found.");
    return record.report;
  }
}
