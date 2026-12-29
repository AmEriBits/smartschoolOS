import { ForbiddenException, NotFoundException, Injectable } from "@nestjs/common";
import { EnrollmentStatus, ReportCardStatus, SchoolMembershipRole, SchoolMembershipStatus, SchoolStatus, TeacherAssignmentStatus } from "@prisma/client";
import type { AuthenticatedUser } from "../../auth/authenticated-user";
import { PrismaService } from "../../database/prisma.service";
import { authorizeSchoolAdmin } from "../schools/authorize-school-admin";
import { TeacherWorkspaceService } from "./teacher-workspace.service";

@Injectable()
export class StudentProgressService {
  constructor(private readonly prisma: PrismaService, private readonly teachers: TeacherWorkspaceService) {}

  async adminClass(slug: string, user: AuthenticatedUser, classArmId: string) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, user);
    return this.classProgress(school.id, classArmId);
  }

  async teacherClass(slug: string, user: AuthenticatedUser, assignmentId: string) {
    const { school, membership } = await this.teachers.authorizeTeacher(slug, user);
    const assignment = await this.prisma.teacherAssignment.findFirst({
      where: { id: assignmentId, schoolId: school.id, teacherMembershipId: membership.id, status: TeacherAssignmentStatus.ACTIVE,
        subjectOffering: { schoolId: school.id } },
      select: { subjectOffering: { select: { id: true, classArmId: true } } },
    });
    if (!assignment) throw new NotFoundException("Active teaching assignment not found.");
    return this.classProgress(school.id, assignment.subjectOffering.classArmId, [assignment.subjectOffering.id]);
  }

  async student(slug: string, user: AuthenticatedUser) {
    if (!user.emailConfirmedAt) throw new ForbiddenException("Verify your email before viewing student progress.");
    const school = await this.activeSchool(slug);
    const membership = await this.prisma.schoolMembership.findFirst({ where: {
      schoolId: school.id, authUserId: user.id, role: SchoolMembershipRole.STUDENT, status: SchoolMembershipStatus.ACTIVE,
      studentId: { not: null }, roleAssignments: { some: { role: { code: "STUDENT", permissions: { some: { permission: { code: "student.learning.access" } } } } } },
    }, select: { studentId: true } });
    if (!membership?.studentId) throw new ForbiddenException("An active student account is required.");
    return this.studentProgress(school.id, membership.studentId);
  }

  async parent(slug: string, user: AuthenticatedUser) {
    if (!user.emailConfirmedAt) throw new ForbiddenException("Verify your email before viewing linked student progress.");
    const school = await this.activeSchool(slug);
    const membership = await this.prisma.schoolMembership.findFirst({ where: {
      schoolId: school.id, authUserId: user.id, role: SchoolMembershipRole.PARENT, status: SchoolMembershipStatus.ACTIVE,
      roleAssignments: { some: { role: { code: "PARENT", permissions: { some: { permission: { code: "guardian.child.read" } } } } } },
    }, select: { guardianRelationships: { where: { schoolId: school.id, status: "ACTIVE" }, select: { permissions: true, studentId: true, student: { select: { firstName: true, lastName: true } } } } } });
    if (!membership) throw new ForbiddenException("An active parent membership is required.");
    const allowed = membership.guardianRelationships.filter((link) => (link.permissions as Record<string, boolean>).academic);
    const progress = await Promise.all(allowed.map(async (link) => ({ student: { id: link.studentId, ...link.student }, ...(await this.studentProgress(school.id, link.studentId)) })));
    return { school: { id: school.id, name: school.name, slug: school.slug }, students: progress };
  }

  private async activeSchool(slug: string) {
    const school = await this.prisma.school.findUnique({ where: { slug }, select: { id: true, name: true, slug: true, status: true } });
    if (!school || school.status !== SchoolStatus.ACTIVE) throw new NotFoundException("Active school workspace not found.");
    return school;
  }

  private async classProgress(schoolId: string, classArmId: string, offeringFilter?: string[]) {
    const classArm = await this.prisma.classArm.findFirst({ where: { id: classArmId, schoolId }, select: {
      id: true, name: true, grade: { select: { name: true } }, academicYearId: true,
      academicYear: { select: { name: true } },
    } });
    if (!classArm) throw new NotFoundException("Class not found in this school.");
    const enrollments = await this.prisma.studentEnrollment.findMany({ where: { schoolId, classArmId, academicYearId: classArm.academicYearId, status: EnrollmentStatus.ACTIVE, student: { schoolId } },
      orderBy: [{ student: { lastName: "asc" } }, { student: { firstName: "asc" } }], select: { studentId: true, student: { select: { firstName: true, lastName: true, studentNumber: true } } } });
    const term = await this.prisma.term.findFirst({ where: { academicYear: { schoolId }, academicYearId: classArm.academicYearId }, orderBy: { startsOn: "desc" }, select: { id: true, name: true, startsOn: true, endsOn: true } });
    const offerings = term ? await this.prisma.subjectOffering.findMany({ where: { schoolId, classArmId, termId: term.id, ...(offeringFilter ? { id: { in: offeringFilter } } : {}) }, select: { id: true, subject: { select: { name: true } } } }) : [];
    return { schoolId, classArm: { id: classArm.id, name: classArm.name, grade: classArm.grade.name }, term, students: await this.summarize(schoolId, enrollments, classArmId, term, offerings) };
  }

  private async studentProgress(schoolId: string, studentId: string) {
    const enrollment = await this.prisma.studentEnrollment.findFirst({ where: { schoolId, studentId, status: EnrollmentStatus.ACTIVE, student: { schoolId }, classArm: { schoolId } }, orderBy: { academicYear: { startsOn: "desc" } }, select: {
      classArmId: true, classArm: { select: { id: true, name: true, grade: { select: { name: true } } } }, academicYearId: true,
      academicYear: { select: { name: true } }, student: { select: { id: true, firstName: true, lastName: true, studentNumber: true } },
    } });
    if (!enrollment) return { enrollment: null, summary: null };
    const term = await this.prisma.term.findFirst({ where: { academicYear: { schoolId }, academicYearId: enrollment.academicYearId }, orderBy: { startsOn: "desc" }, select: { id: true, name: true, startsOn: true, endsOn: true } });
    const offerings = term ? await this.prisma.subjectOffering.findMany({ where: { schoolId, classArmId: enrollment.classArmId, termId: term.id }, select: { id: true, subject: { select: { name: true } } } }) : [];
    const [row] = await this.summarize(schoolId, [{ studentId, student: enrollment.student }], enrollment.classArmId, term, offerings);
    return { enrollment: { classArm: { name: enrollment.classArm.name, grade: enrollment.classArm.grade.name }, academicYear: enrollment.academicYear.name }, term, summary: row };
  }

  private async summarize(schoolId: string, enrollments: Array<{ studentId: string; student: { firstName: string; lastName: string; studentNumber?: string | null } }>, classArmId: string, term: { id: string; startsOn: Date; endsOn: Date } | null, offerings: Array<{ id: string; subject: { name: string } }>) {
    const studentIds = enrollments.map((e) => e.studentId);
    if (!studentIds.length) return [];
    const offeringIds = offerings.map((o) => o.id);
    const marksQuery = this.prisma.attendanceMark.findMany({ where: { studentId: { in: studentIds }, session: { schoolId, classArmId, ...(term ? { date: { gte: term.startsOn, lte: term.endsOn } } : {}) } }, select: { studentId: true, status: true } });
    const assessmentQuery = offeringIds.length ? this.prisma.assessment.findMany({ where: { schoolId, subjectOfferingId: { in: offeringIds }, status: "PUBLISHED", ...(term ? { createdAt: { lte: term.endsOn } } : {}) }, select: { id: true, subjectOfferingId: true, maxScore: true, results: { where: { schoolId, studentId: { in: studentIds } }, select: { studentId: true, score: true, submittedAt: true } } } }) : Promise.resolve([]);
    const coverageQuery: Promise<{ status: string }[]> = offeringIds.length ? this.prisma.curriculumCoverage.findMany({ where: { offeringId: { in: offeringIds }, topic: { plan: { schoolId, status: "PUBLISHED", ...(term ? { termId: term.id } : {}) } } }, select: { status: true } }) : Promise.resolve([]);
    const reportQuery = term ? this.prisma.reportCard.findMany({ where: { schoolId, classArmId, termId: term.id, studentId: { in: studentIds }, status: ReportCardStatus.PUBLISHED }, select: { studentId: true, attendancePresent: true, attendanceAbsent: true, attendanceLate: true, attendanceExcused: true, attendanceTotal: true, subjects: { select: { scorePercent: true, gradeLabel: true, teacherComment: true, subjectOffering: { select: { subject: { select: { name: true } } } } } } } }) : Promise.resolve([]);
    const [marks, assessments, coverages, reports] = await Promise.all([marksQuery, assessmentQuery, coverageQuery, reportQuery]);
    const covered = coverages.filter((c) => c.status === "COVERED").length;
    const attendanceByStudent = new Map<string, Record<string, number>>();
    for (const mark of marks) { const row = attendanceByStudent.get(mark.studentId) ?? { present: 0, absent: 0, late: 0, excused: 0, total: 0 }; row[mark.status.toLowerCase()] = (row[mark.status.toLowerCase()] ?? 0) + 1; row.total++; attendanceByStudent.set(mark.studentId, row); }
    const reportByStudent = new Map(reports.map((r) => [r.studentId, r]));
    return enrollments.map(({ studentId, student }) => {
      const results = assessments.flatMap((a) => a.results.filter((r) => r.studentId === studentId).map((r) => ({ score: r.score, maxScore: a.maxScore, submitted: !!r.submittedAt })));
      const graded = results.filter((r) => r.score !== null);
      const attendance = attendanceByStudent.get(studentId) ?? { present: 0, absent: 0, late: 0, excused: 0, total: 0 };
      const report = reportByStudent.get(studentId);
      return { student: { id: studentId, ...student }, attendance, assessments: { published: assessments.length, submitted: results.filter((r) => r.submitted).length, marked: graded.length, pending: Math.max(0, assessments.length - graded.length), averagePercent: graded.length ? Math.round(graded.reduce((sum, r) => sum + ((r.score ?? 0) / r.maxScore) * 100, 0) / graded.length) : null }, curriculum: { covered, total: coverages.length, percent: coverages.length ? Math.round((covered / coverages.length) * 100) : null }, reportCard: report ? { published: true, attendance: { present: report.attendancePresent, absent: report.attendanceAbsent, late: report.attendanceLate, excused: report.attendanceExcused, total: report.attendanceTotal }, subjects: report.subjects.map((s) => ({ subject: s.subjectOffering.subject.name, scorePercent: s.scorePercent, gradeLabel: s.gradeLabel, teacherComment: s.teacherComment })) } : null };
    });
  }
}
