import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { EnrollmentStatus, Prisma, TeacherAssignmentStatus } from "@prisma/client";
import type { AuthenticatedUser } from "../../auth/authenticated-user";
import { PrismaService } from "../../database/prisma.service";
import { authorizeSchoolAdmin } from "../schools/authorize-school-admin";
import { TeacherWorkspaceService } from "./teacher-workspace.service";
import { StudentWorkspaceService } from "./student-workspace.service";
import { ParentWorkspaceService } from "./parent-workspace.service";
import { attendanceDate } from "./attendance-date";
import { emptyTimetable, overlaps, timetableData, type TimetableData } from "./timetable.types";
import type { SaveTimetableDto } from "./timetable.dto";

@Injectable()
export class TimetableService {
  constructor(private readonly prisma: PrismaService, private readonly teachers: TeacherWorkspaceService,
    private readonly students: StudentWorkspaceService, private readonly parents: ParentWorkspaceService) {}

  private async term(schoolId: string, termId: string) {
    const term = await this.prisma.term.findFirst({ where: { id: termId, academicYear: { schoolId } } });
    if (!term) throw new NotFoundException("Term not found.");
    return term;
  }

  async admin(slug: string, user: AuthenticatedUser) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, user);
    const [terms, assignments, plans] = await Promise.all([
      this.prisma.term.findMany({ where: { academicYear: { schoolId: school.id } }, include: { academicYear: true }, orderBy: { startsOn: "desc" } }),
      this.prisma.teacherAssignment.findMany({ where: { schoolId: school.id, status: TeacherAssignmentStatus.ACTIVE },
        include: { teacher: { select: { id: true, email: true } }, subjectOffering: {
          include: { subject: true, classArm: { include: { campus: true, grade: true } } } } } }),
      this.prisma.timetablePlan.findMany({ where: { schoolId: school.id } }),
    ]);
    return { terms, assignments, plans };
  }

  private async validate(schoolId: string, termId: string, data: TimetableData) {
    const term = await this.term(schoolId, termId);
    const periods = new Map(data.periods.map(p => [p.id, p]));
    const entries = new Map(data.entries.map(e => [e.id, e]));
    if (periods.size !== data.periods.length || entries.size !== data.entries.length ||
      new Set(data.periods.map(p => p.number)).size !== data.periods.length) throw new BadRequestException("Period numbers and IDs must be unique.");
    for (const [i, p] of data.periods.entries()) {
      if (p.start >= p.end || data.periods.slice(i + 1).some(q => overlaps(p, q))) throw new BadRequestException("Periods must have valid, non-overlapping times.");
    }
    const ids = [...new Set([...data.entries.map(e => e.assignmentId), ...data.covers.map(c => c.assignmentId)])];
    const assignments = await this.prisma.teacherAssignment.findMany({ where: { id: { in: ids }, schoolId, status: TeacherAssignmentStatus.ACTIVE },
      include: { subjectOffering: { include: { classArm: true } } } });
    const byId = new Map(assignments.map(a => [a.id, a]));
    if (byId.size !== ids.length) throw new BadRequestException("Choose active teaching assignments.");
    const resources = (e: TimetableData["entries"][number], assignmentId = e.assignmentId) => {
      const a = byId.get(e.assignmentId)!;
      return { teacher: byId.get(assignmentId)!.teacherMembershipId, classId: a.subjectOffering.classArmId,
        room: e.room.trim() ? a.subjectOffering.classArm.campusId + ":" + e.room.trim().toLowerCase() : "" };
    };
    for (const e of data.entries) {
      if (!periods.has(e.periodId) || byId.get(e.assignmentId)?.subjectOffering.termId !== termId)
        throw new BadRequestException("Each lesson must use a period and assignment from this term.");
    }
    const clash = (a: ReturnType<typeof resources>, b: ReturnType<typeof resources>) =>
      a.teacher === b.teacher || a.classId === b.classId || Boolean(a.room && a.room === b.room);
    for (const [i, a] of data.entries.entries()) for (const b of data.entries.slice(i + 1)) {
      if (a.day === b.day && overlaps(periods.get(a.periodId)!, periods.get(b.periodId)!) && clash(resources(a), resources(b)))
        throw new ConflictException("A teacher, class or room is already booked in this period.");
    }
    const seen = new Set<string>();
    for (const c of data.covers) {
      const e = entries.get(c.entryId);
      const date = attendanceDate(c.date);
      const day = date.getUTCDay() || 7;
      const key = c.entryId + ":" + c.date;
      if (!e || day !== e.day || date < term.startsOn || date > term.endsOn || seen.has(key))
        throw new BadRequestException("Cover must be unique and match a lesson date within the term.");
      seen.add(key);
      if (byId.get(c.assignmentId)!.teacherMembershipId === byId.get(e.assignmentId)!.teacherMembershipId)
        throw new BadRequestException("Choose a different teacher for cover.");
      for (const other of data.entries) {
        if (other.id === e.id || other.day !== day || !overlaps(periods.get(e.periodId)!, periods.get(other.periodId)!)) continue;
        const cover = data.covers.find(x => x.entryId === other.id && x.date === c.date);
        if (clash(resources(e, c.assignmentId), resources(other, cover?.assignmentId ?? other.assignmentId)))
          throw new ConflictException("Substitute teacher is already booked.");
      }
    }
  }

  async save(slug: string, termId: string, user: AuthenticatedUser, input: SaveTimetableDto) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, user);
    await this.validate(school.id, termId, input);
    const draft = { periods: input.periods, entries: input.entries, covers: input.covers } as unknown as Prisma.InputJsonValue;
    const existing = await this.prisma.timetablePlan.findUnique({ where: { schoolId_termId: { schoolId: school.id, termId } } });
    if (!existing) {
      if (input.revision !== 0) throw new ConflictException("Reload the timetable before saving.");
      try { return await this.prisma.timetablePlan.create({ data: { schoolId: school.id, termId, draft, revision: 1 } }); }
      catch (e) { if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new ConflictException("Reload the timetable before saving."); throw e; }
    }
    const changed = await this.prisma.timetablePlan.updateMany({ where: { id: existing.id, revision: input.revision },
      data: { draft, revision: { increment: 1 } } });
    if (!changed.count) throw new ConflictException("Another editor changed this timetable. Reload before saving.");
    return this.prisma.timetablePlan.findUniqueOrThrow({ where: { id: existing.id } });
  }

  async publish(slug: string, termId: string, user: AuthenticatedUser, revision: number) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, user);
    const plan = await this.prisma.timetablePlan.findUnique({ where: { schoolId_termId: { schoolId: school.id, termId } } });
    if (!plan) throw new NotFoundException("Save a draft first.");
    if (plan.revision !== revision) throw new ConflictException("Reload the timetable before publishing.");
    const data = timetableData(plan.draft);
    if (!data.entries.length) throw new BadRequestException("Add at least one lesson before publishing.");
    await this.validate(school.id, termId, data);
    try {
      return await this.prisma.$transaction(async tx => {
        await this.checkOtherPublishedTerms(tx, school.id, termId, data);
        const changed = await tx.timetablePlan.updateMany({ where: { id: plan.id, revision },
          data: { published: plan.draft as Prisma.InputJsonValue, publishedAt: new Date(), revision: { increment: 1 } } });
        if (!changed.count) throw new ConflictException("Reload the timetable before publishing.");
        return tx.timetablePlan.findUniqueOrThrow({ where: { id: plan.id } });
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2034")
        throw new ConflictException("Another timetable was published concurrently. Try publishing again.");
      throw e;
    }
  }

  private async checkOtherPublishedTerms(tx: Prisma.TransactionClient, schoolId: string, termId: string, data: TimetableData) {
    const term = await tx.term.findUniqueOrThrow({ where: { id: termId } });
    const others = await tx.timetablePlan.findMany({ where: { schoolId, termId: { not: termId }, publishedAt: { not: null },
      term: { startsOn: { lte: term.endsOn }, endsOn: { gte: term.startsOn } } }, include: { term: true } });
    if (!others.length) return;
    const assignments = await tx.teacherAssignment.findMany({ where: { schoolId }, include: {
      subjectOffering: { include: { classArm: { select: { id: true, campusId: true } } } } } });
    const byId = new Map(assignments.map(a => [a.id, a]));
    function effectiveTeacher(d: TimetableData, e: TimetableData["entries"][number], date: string) {
      const cover = d.covers.find(c => c.entryId === e.id && c.date === date);
      return byId.get(cover?.assignmentId ?? e.assignmentId)?.teacherMembershipId;
    }
    for (const other of others) {
      const d = timetableData(other.published);
      const first = new Date(Math.max(term.startsOn.getTime(), other.term.startsOn.getTime()));
      const last = Math.min(term.endsOn.getTime(), other.term.endsOn.getTime());
      for (const a of data.entries) for (const b of d.entries) {
        const ap = data.periods.find(p => p.id === a.periodId);
        const bp = d.periods.find(p => p.id === b.periodId);
        const aa = byId.get(a.assignmentId)?.subjectOffering.classArm;
        const ba = byId.get(b.assignmentId)?.subjectOffering.classArm;
        if (a.day !== b.day || !ap || !bp || !aa || !ba || !overlaps(ap, bp)) continue;
        const sameRoom = !!a.room.trim() && aa.campusId === ba.campusId && a.room.trim().toLowerCase() === b.room.trim().toLowerCase();
        for (let time = first.getTime(); time <= last; time += 86400000) {
          const date = new Date(time);
          if ((date.getUTCDay() || 7) !== a.day) continue;
          const day = date.toISOString().slice(0, 10);
          if (aa.id === ba.id || sameRoom || effectiveTeacher(data, a, day) === effectiveTeacher(d, b, day))
            throw new ConflictException("This timetable clashes with a published lesson in another overlapping term.");
        }
      }
    }
  }

  private async view(schoolId: string, assignmentIds: string[], classIds: string[]) {
    const [plans, assignments] = await Promise.all([
      this.prisma.timetablePlan.findMany({ where: { schoolId, publishedAt: { not: null } }, include: { term: true } }),
      this.prisma.teacherAssignment.findMany({ where: { schoolId }, include: { teacher: { select: { email: true } },
        subjectOffering: { include: { subject: true, classArm: { include: { grade: true, campus: true } } } } } }),
    ]);
    const byId = new Map(assignments.map(a => [a.id, a]));
    return plans.flatMap(plan => {
      const data = timetableData(plan.published);
      return data.entries.flatMap(e => {
        const a = byId.get(e.assignmentId);
        const p = data.periods.find(x => x.id === e.periodId);
        if (!a || !p || !(assignmentIds.includes(a.id) || classIds.includes(a.subjectOffering.classArmId) ||
          data.covers.some(c => c.entryId === e.id && assignmentIds.includes(c.assignmentId)))) return [];
        return [{ ...e, period: p, term: { id: plan.term.id, name: plan.term.name, startsOn: plan.term.startsOn, endsOn: plan.term.endsOn },
          subject: a.subjectOffering.subject.name, className: a.subjectOffering.classArm.grade.name + " " + a.subjectOffering.classArm.name,
          campus: a.subjectOffering.classArm.campus.name, teacher: a.teacher.email,
          assignedToViewer: assignmentIds.includes(a.id),
          coverDatesForViewer: data.covers.filter(c => c.entryId === e.id && assignmentIds.includes(c.assignmentId)).map(c => c.date),
          covers: data.covers.filter(c => c.entryId === e.id).map(c => ({ date: c.date, teacher: byId.get(c.assignmentId)?.teacher.email ?? "", assignmentId: c.assignmentId })) }];
      });
    }).sort((a, b) => a.day - b.day || a.period.start.localeCompare(b.period.start));
  }

  async attendanceOwner(schoolId: string, teacherId: string, assignmentId: string,
    scheduled: { entryId: string; day: string; period: number }) {
    const date = attendanceDate(scheduled.day);
    const plans = await this.prisma.timetablePlan.findMany({ where: { schoolId, publishedAt: { not: null },
      term: { startsOn: { lte: date }, endsOn: { gte: date } } } });
    for (const plan of plans) {
      const data = timetableData(plan.published);
      const entry = data.entries.find(e => e.id === scheduled.entryId && e.assignmentId === assignmentId && e.day === (date.getUTCDay() || 7));
      if (!entry || data.periods.find(p => p.id === entry.periodId)?.number !== scheduled.period) continue;
      const cover = data.covers.find(c => c.entryId === entry.id && c.date === scheduled.day);
      const effective = await this.prisma.teacherAssignment.findFirst({ where: { id: cover?.assignmentId ?? assignmentId,
        schoolId, teacherMembershipId: teacherId, status: "ACTIVE" }, select: { id: true } });
      if (effective) {
        const original = await this.prisma.teacherAssignment.findUniqueOrThrow({ where: { id: assignmentId }, select: { teacherMembershipId: true } });
        return original.teacherMembershipId;
      }
    }
    throw new BadRequestException("This published lesson is not assigned to you on the selected date.");
  }

  async teacherView(slug: string, user: AuthenticatedUser) {
    const { school, membership } = await this.teachers.authorizeTeacher(slug, user);
    const assignments = await this.prisma.teacherAssignment.findMany({ where: { schoolId: school.id, teacherMembershipId: membership.id, status: "ACTIVE" }, select: { id: true } });
    return this.view(school.id, assignments.map(a => a.id), []);
  }
  async studentView(slug: string, user: AuthenticatedUser) {
    const workspace = await this.students.getWorkspace(slug, user);
    if (workspace.needsPasswordChange || !("classes" in workspace) || !workspace.classes) return [];
    return this.view(workspace.school.id, [], workspace.classes.map(c => c.classArm.id));
  }
  async parentView(user: AuthenticatedUser) {
    const workspace = await this.parents.getFamilyWorkspace(user);
    return Promise.all(workspace.children.filter(c => c.permissions && (c.permissions as Record<string, boolean>).academic).map(async c => {
      const enrollments = await this.prisma.studentEnrollment.findMany({ where: { schoolId: c.school.id, studentId: c.student.id, status: EnrollmentStatus.ACTIVE }, select: { classArmId: true } });
      return { child: c.student.firstName + " " + c.student.lastName, school: c.school.name, entries: await this.view(c.school.id, [], enrollments.map(e => e.classArmId)) };
    }));
  }
}
