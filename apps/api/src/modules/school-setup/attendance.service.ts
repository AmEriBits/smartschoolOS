import { attendanceDate } from "./attendance-date";
export { attendanceDate } from "./attendance-date";
import { TimetableService } from "./timetable.service";
import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { AttendanceKind, AttendanceStatus, EnrollmentStatus, Prisma } from "@prisma/client";
import type { AuthenticatedUser } from "../../auth/authenticated-user";
import { PrismaService } from "../../database/prisma.service";
import { authorizeSchoolAdmin } from "../schools/authorize-school-admin";
import { publishStudentFamilyUpdate } from "./student-family-updates";
import { TeacherWorkspaceService } from "./teacher-workspace.service";
import type { CorrectAttendanceDto, SubmitAttendanceDto } from "./attendance.dto";


export function attendanceScope(kind: AttendanceKind, classId: string, offeringId: string, period: number) {
  if (kind === "DAILY" && period === 0) return `daily:${classId}`;
  if (kind === "LESSON" && Number.isInteger(period) && period >= 1 && period <= 30) return `lesson:${offeringId}:${period}`;
  throw new BadRequestException("Daily attendance uses period 0. Lesson attendance requires a period from 1 to 30.");
}

const markSelection = { student: { select: { id: true, firstName: true, lastName: true, studentNumber: true } } } as const;

@Injectable()
export class AttendanceService {
  constructor(private readonly prisma: PrismaService, private readonly teachers: TeacherWorkspaceService, private readonly timetable: TimetableService) {}

  private async assignment(slug: string, id: string, user: AuthenticatedUser, scheduled?: { entryId: string; day: string; period: number }) {
    const { school, membership } = await this.teachers.authorizeTeacher(slug, user);
    let ownerId = membership.id;
    if (scheduled) ownerId = await this.timetable.attendanceOwner(school.id, membership.id, id, scheduled);
    const assignment = await this.teachers.findTeacherAssignment(school.id, ownerId, id);
    const offering = await this.prisma.teacherAssignment.findUniqueOrThrow({
      where: { id: assignment.id }, select: { subjectOfferingId: true },
    });
    return { school, assignment, offeringId: offering.subjectOfferingId };
  }

  async teacherSheet(slug: string, id: string, user: AuthenticatedUser, day: string, kind: AttendanceKind, period: number, entryId?: string) {
    const { school, assignment, offeringId } = await this.assignment(slug, id, user, entryId && kind === "LESSON" ? { entryId, day, period } : undefined);
    const date = attendanceDate(day);
    const classArm = assignment.subjectOffering.classArm;
    const scopeKey = attendanceScope(kind, classArm.id, offeringId, period);
    const [roster, session] = await Promise.all([
      this.prisma.studentEnrollment.findMany({
        where: { schoolId: school.id, classArmId: classArm.id, status: EnrollmentStatus.ACTIVE, student: { schoolId: school.id } },
        select: { student: { select: { id: true, firstName: true, lastName: true, studentNumber: true } } },
        orderBy: [{ student: { lastName: "asc" } }, { student: { firstName: "asc" } }],
      }),
      this.prisma.attendanceSession.findUnique({
        where: { schoolId_date_scopeKey: { schoolId: school.id, date, scopeKey } },
        include: { marks: { include: markSelection } },
      }),
    ]);
    return { roster: roster.map(r => r.student), session };
  }

  async submit(slug: string, id: string, user: AuthenticatedUser, input: SubmitAttendanceDto) {
    const { school, assignment, offeringId } = await this.assignment(slug, id, user, input.entryId && input.kind === "LESSON" ? { entryId: input.entryId, day: input.date, period: input.period } : undefined);
    const date = attendanceDate(input.date);
    const classArm = assignment.subjectOffering.classArm;
    const scopeKey = attendanceScope(input.kind, classArm.id, offeringId, input.period);
    const term = assignment.subjectOffering.term;
    if (date < new Date(term.startsOn) || date > new Date(term.endsOn)) {
      throw new BadRequestException("Attendance date must be within the assigned term.");
    }
    try {
      return await this.prisma.$transaction(async tx => {
        const roster = await tx.studentEnrollment.findMany({
          where: { schoolId: school.id, classArmId: classArm.id, status: EnrollmentStatus.ACTIVE, student: { schoolId: school.id } },
          select: { studentId: true },
        });
        const expected = new Set(roster.map(r => r.studentId));
        const submitted = new Set(input.marks.map(m => m.studentId));
        if (!expected.size || submitted.size !== input.marks.length || submitted.size !== expected.size ||
          [...submitted].some(studentId => !expected.has(studentId))) {
          throw new BadRequestException("Submit exactly one mark for each currently enrolled student.");
        }
        const session = await tx.attendanceSession.create({ data: {
          schoolId: school.id, classArmId: classArm.id, subjectOfferingId: input.kind === "LESSON" ? offeringId : null,
          kind: input.kind, date, period: input.period, scopeKey, submittedByAuthId: user.id,
          marks: { create: input.marks.map(m => ({ studentId: m.studentId, status: m.status })) },
        }, include: { marks: { include: markSelection } } });
        await tx.auditEvent.create({ data: { actorAuthId: user.id, actorEmail: user.email, action: "attendance.submitted",
          entityType: "attendance_session", entityId: session.id, details: { schoolId: school.id, kind: input.kind, date: input.date } } });
        for (const mark of session.marks.filter(m => m.status === "ABSENT")) {
          await publishStudentFamilyUpdate(tx, { schoolId: school.id, studentId: mark.studentId, kind: "ATTENDANCE",
            title: "Attendance absence recorded", message: `${input.date}: ${input.kind === "DAILY" ? "Absent from school" : `Absent from ${assignment.subjectOffering.subject.name}, period ${input.period}`}.` });
        }
        return session;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictException("Attendance has already been submitted for this session. Ask an administrator to correct it.");
      }
      throw error;
    }
  }

  async adminList(slug: string, user: AuthenticatedUser, day: string) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, user);
    const date = attendanceDate(day);
    return this.prisma.attendanceSession.findMany({
      where: { schoolId: school.id, date },
      include: { classArm: { select: { name: true, grade: { select: { name: true } } } },
        subjectOffering: { select: { subject: { select: { name: true } } } }, marks: { include: markSelection } },
      orderBy: [{ kind: "asc" }, { period: "asc" }],
    });
  }

  async adminSummary(slug: string, user: AuthenticatedUser, day: string) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, user);
    const date = attendanceDate(day);
    const sessions = await this.prisma.attendanceSession.findMany({
      where: { schoolId: school.id, date },
      select: { kind: true, marks: { select: { status: true } } },
    });
    const counts = {
      DAILY: { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0 },
      LESSON: { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0 },
    };
    for (const session of sessions) for (const mark of session.marks) counts[session.kind][mark.status]++;
    return { date: day, counts, registers: sessions.length };
  }

  async history(slug: string, user: AuthenticatedUser, sessionId: string) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, user);
    const session = await this.prisma.attendanceSession.findFirst({ where: { id: sessionId, schoolId: school.id }, select: { id: true } });
    if (!session) throw new NotFoundException("Attendance session not found.");
    const marks = await this.prisma.attendanceMark.findMany({ where: { sessionId }, select: { id: true } });
    return this.prisma.auditEvent.findMany({ where: { OR: [
      { entityType: "attendance_session", entityId: sessionId },
      { entityType: "attendance_mark", entityId: { in: marks.map(m => m.id) } },
    ] }, orderBy: { createdAt: "desc" } });
  }

  async correct(slug: string, user: AuthenticatedUser, markId: string, input: CorrectAttendanceDto) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, user);
    const reason = input.reason.trim();
    if (!reason) throw new BadRequestException("A correction reason is required.");
    return this.prisma.$transaction(async tx => {
      const mark = await tx.attendanceMark.findFirst({ where: { id: markId, session: { schoolId: school.id } }, include: { session: true } });
      if (!mark) throw new NotFoundException("Attendance mark not found.");
      if (mark.status === input.status) throw new BadRequestException("Choose a different status.");
      const changed = await tx.attendanceMark.updateMany({ where: { id: markId, version: input.version },
        data: { status: input.status, version: { increment: 1 } } });
      if (!changed.count) throw new ConflictException("This mark has changed. Refresh before correcting it.");
      await tx.auditEvent.create({ data: { actorAuthId: user.id, actorEmail: user.email, action: "attendance.corrected",
        entityType: "attendance_mark", entityId: markId, details: { sessionId: mark.sessionId, schoolId: school.id,
          previous: mark.status, next: input.status, reason } } });
      if (mark.status === AttendanceStatus.ABSENT || input.status === AttendanceStatus.ABSENT) {
        await publishStudentFamilyUpdate(tx, { schoolId: school.id, studentId: mark.studentId, kind: "ATTENDANCE_CORRECTION",
          title: "Attendance record corrected", message: `${mark.session.date.toISOString().slice(0, 10)}: ${mark.session.kind === "DAILY" ? "Daily" : `Lesson, period ${mark.session.period}`} attendance changed from ${mark.status} to ${input.status}.` });
      }
      return tx.attendanceMark.findUniqueOrThrow({ where: { id: markId } });
    });
  }

  async family(user: AuthenticatedUser) {
    if (!user.emailConfirmedAt) throw new BadRequestException("Verify your email to view attendance.");
    const links = await this.prisma.guardianRelationship.findMany({
      where: { status: "ACTIVE", guardianMembership: { authUserId: user.id, status: "ACTIVE", role: "PARENT",
        school: { status: "ACTIVE" }, roleAssignments: { some: { role: { code: "PARENT", permissions: { some: { permission: { code: "guardian.child.read" } } } } } } } },
      select: { schoolId: true, studentId: true, permissions: true, guardianMembership: { select: { school: { select: { name: true, slug: true } } } } },
    });
    const since = new Date(); since.setUTCDate(since.getUTCDate() - 30);
    return Promise.all(links.filter(l => (l.permissions as Record<string, boolean>).academic === true).map(async link => {
      const marks = await this.prisma.attendanceMark.findMany({ where: { studentId: link.studentId,
        session: { schoolId: link.schoolId, date: { gte: since } } },
        include: { session: { include: { subjectOffering: { select: { subject: { select: { name: true } } } } } } },
        orderBy: { session: { date: "desc" } }, take: 100 });
      return { schoolSlug: link.guardianMembership.school.slug, studentId: link.studentId,
        marks: marks.map(m => ({ id: m.id, status: m.status, date: m.session.date, kind: m.session.kind,
          period: m.session.period, subject: m.session.subjectOffering?.subject.name ?? null })) };
    }));
  }
}
