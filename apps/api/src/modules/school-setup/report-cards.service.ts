import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { AttendanceStatus, EnrollmentStatus, ReportCardStatus, SchoolMembershipRole, SchoolMembershipStatus, SchoolStatus, TeacherAssignmentStatus } from "@prisma/client";
import type { AuthenticatedUser } from "../../auth/authenticated-user";
import { PrismaService } from "../../database/prisma.service";
import { authorizeSchoolAdmin } from "../schools/authorize-school-admin";
import type { GenerateReportCardsDto, ReportCardCommentDto } from "./report-cards.dto";

@Injectable()
export class ReportCardsService {
  constructor(private readonly prisma: PrismaService) {}

  async adminList(slug: string, user: AuthenticatedUser) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, user);
    const [years, classes, cards] = await Promise.all([
      this.prisma.academicYear.findMany({ where: { schoolId: school.id }, orderBy: { startsOn: "desc" }, include: { terms: { orderBy: { order: "asc" }, select: { id: true, name: true, startsOn: true, endsOn: true } } } }),
      this.prisma.classArm.findMany({ where: { schoolId: school.id }, orderBy: [{ academicYear: { startsOn: "desc" } }, { grade: { displayOrder: "asc" } }, { name: "asc" }], select: { id: true, name: true, academicYearId: true, academicYear: { select: { name: true } }, grade: { select: { name: true } }, campus: { select: { name: true } } } }),
      this.prisma.reportCard.findMany({ where: { schoolId: school.id }, orderBy: [{ term: { startsOn: "desc" } }, { student: { lastName: "asc" } }, { student: { firstName: "asc" } }], include: this.cardInclude }),
    ]);
    return { school: { id: school.id, name: school.name, slug: school.slug }, years, classes, cards };
  }

  async generate(slug: string, user: AuthenticatedUser, input: GenerateReportCardsDto) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, user);
    const [classArm, term] = await Promise.all([
      this.prisma.classArm.findFirst({ where: { id: input.classArmId, schoolId: school.id } }),
      this.prisma.term.findFirst({ where: { id: input.termId, academicYear: { schoolId: school.id } } }),
    ]);
    if (!classArm || !term || classArm.academicYearId !== term.academicYearId) throw new NotFoundException("Choose a class and term from the same school year.");
    const [enrollments, offerings] = await Promise.all([
      this.prisma.studentEnrollment.findMany({ where: { schoolId: school.id, classArmId: classArm.id, academicYearId: term.academicYearId, status: EnrollmentStatus.ACTIVE, student: { schoolId: school.id } }, select: { studentId: true } }),
      this.prisma.subjectOffering.findMany({ where: { schoolId: school.id, classArmId: classArm.id, termId: term.id }, include: { subject: { select: { name: true } }, assessments: { where: { schoolId: school.id, status: "PUBLISHED" }, include: { results: { where: { schoolId: school.id, markedAt: { not: null }, score: { not: null } }, select: { studentId: true, score: true } } } } } }),
    ]);
    if (!enrollments.length) throw new ConflictException("This class has no active students to include.");
    if (!offerings.length) throw new ConflictException("This class has no subjects offered for the selected term.");
    const studentIds = enrollments.map((enrollment) => enrollment.studentId);
    const marks = await this.prisma.attendanceMark.findMany({ where: { studentId: { in: studentIds }, session: { schoolId: school.id, classArmId: classArm.id, date: { gte: term.startsOn, lte: term.endsOn } } }, select: { studentId: true, status: true } });
    const bands = await this.prisma.gradingBand.findMany({ where: { schoolId: school.id }, orderBy: { displayOrder: "asc" } });
    const byStudent = new Map<string, Record<AttendanceStatus, number>>();
    for (const id of studentIds) byStudent.set(id, { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0 });
    for (const mark of marks) { const counts = byStudent.get(mark.studentId); if (counts) counts[mark.status] += 1; }

    const created = await this.prisma.$transaction(async (tx) => {
      const output = [];
      for (const studentId of studentIds) {
        const counts = byStudent.get(studentId)!;
        const card = await tx.reportCard.upsert({
          where: { schoolId_studentId_termId: { schoolId: school.id, studentId, termId: term.id } },
          create: { schoolId: school.id, studentId, classArmId: classArm.id, termId: term.id, attendancePresent: counts.PRESENT, attendanceAbsent: counts.ABSENT, attendanceLate: counts.LATE, attendanceExcused: counts.EXCUSED, attendanceTotal: marks.filter((mark) => mark.studentId === studentId).length },
          update: { classArmId: classArm.id, attendancePresent: counts.PRESENT, attendanceAbsent: counts.ABSENT, attendanceLate: counts.LATE, attendanceExcused: counts.EXCUSED, attendanceTotal: marks.filter((mark) => mark.studentId === studentId).length, generatedAt: new Date() },
        });
        if (card.status === ReportCardStatus.PUBLISHED) throw new ConflictException("A report card in this term is already published. Published reports are locked.");
        for (const offering of offerings) {
          let totalScore = 0; let totalPossible = 0; let count = 0;
          for (const assessment of offering.assessments) for (const result of assessment.results) if (result.studentId === studentId && result.score !== null) { totalScore += result.score; totalPossible += assessment.maxScore; count += 1; }
          const scorePercent = totalPossible ? Math.round((totalScore / totalPossible) * 100) : null;
          const gradeLabel = scorePercent === null ? null : bands.find((band) => scorePercent >= band.minPercent && scorePercent <= band.maxPercent)?.label ?? null;
          await tx.reportCardSubject.upsert({ where: { reportCardId_subjectOfferingId: { reportCardId: card.id, subjectOfferingId: offering.id } }, create: { reportCardId: card.id, subjectOfferingId: offering.id, assessmentCount: count, scorePercent, gradeLabel }, update: { assessmentCount: count, scorePercent, gradeLabel } });
        }
        output.push(card.id);
      }
      await tx.auditEvent.create({ data: { actorAuthId: user.id, actorEmail: user.email, action: "report_card.generated", entityType: "class_arm", entityId: classArm.id, details: { schoolId: school.id, termId: term.id, reportCards: output.length } } });
      return output.length;
    });
    return { generated: created };
  }

  async publish(slug: string, user: AuthenticatedUser, input: GenerateReportCardsDto) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, user);
    const cards = await this.prisma.reportCard.findMany({ where: { schoolId: school.id, classArmId: input.classArmId, termId: input.termId, status: ReportCardStatus.DRAFT }, select: { id: true } });
    if (!cards.length) throw new ConflictException("Generate draft reports for this class and term before publishing.");
    await this.prisma.$transaction(async (tx) => {
      await tx.reportCard.updateMany({ where: { id: { in: cards.map((card) => card.id) }, schoolId: school.id, status: ReportCardStatus.DRAFT }, data: { status: ReportCardStatus.PUBLISHED, publishedAt: new Date(), publishedByAuthId: user.id } });
      await tx.auditEvent.create({ data: { actorAuthId: user.id, actorEmail: user.email, action: "report_card.published", entityType: "class_arm", entityId: input.classArmId, details: { schoolId: school.id, termId: input.termId, count: cards.length } } });
    });
    return { published: cards.length };
  }

  async comment(slug: string, user: AuthenticatedUser, reportCardId: string, offeringId: string, input: ReportCardCommentDto) {
    const { school, membership } = await this.teacher(slug, user);
    const card = await this.prisma.reportCard.findFirst({ where: { id: reportCardId, schoolId: school.id, status: ReportCardStatus.DRAFT }, select: { id: true, termId: true, classArmId: true } });
    if (!card) throw new NotFoundException("Draft report card not found.");
    const assigned = await this.prisma.teacherAssignment.findFirst({ where: { schoolId: school.id, teacherMembershipId: membership.id, status: TeacherAssignmentStatus.ACTIVE, subjectOfferingId: offeringId, subjectOffering: { classArmId: card.classArmId, termId: card.termId } }, select: { id: true } });
    if (!assigned) throw new ForbiddenException("You can comment only on subjects assigned to you in this class and term.");
    const subject = await this.prisma.reportCardSubject.findUnique({ where: { reportCardId_subjectOfferingId: { reportCardId, subjectOfferingId: offeringId } } });
    if (!subject) throw new NotFoundException("This subject is not on the report card.");
    const updated = await this.prisma.reportCardSubject.update({ where: { id: subject.id }, data: { teacherComment: input.comment.trim() || null } });
    await this.prisma.auditEvent.create({ data: { actorAuthId: user.id, actorEmail: user.email, action: "report_card.subject_comment.updated", entityType: "report_card_subject", entityId: subject.id, details: { schoolId: school.id, reportCardId, offeringId } } });
    return updated;
  }

  async teacherList(slug: string, user: AuthenticatedUser) {
    const { school, membership } = await this.teacher(slug, user);
    const assignments = await this.prisma.teacherAssignment.findMany({ where: { schoolId: school.id, teacherMembershipId: membership.id, status: TeacherAssignmentStatus.ACTIVE }, select: { subjectOfferingId: true, subjectOffering: { select: { id: true, classArmId: true, termId: true, classArm: { select: { name: true, grade: { select: { name: true } } } }, subject: { select: { name: true } }, term: { select: { name: true, academicYear: { select: { name: true } } } } } } } });
    const pairs = assignments.map(({ subjectOffering }) => ({ classArmId: subjectOffering.classArmId, termId: subjectOffering.termId }));
    const cards = pairs.length ? await this.prisma.reportCard.findMany({ where: { schoolId: school.id, status: ReportCardStatus.DRAFT, OR: pairs }, orderBy: [{ term: { startsOn: "desc" } }, { student: { lastName: "asc" } }], include: this.cardInclude }) : [];
    const offeringIds = new Set(assignments.map((item) => item.subjectOfferingId));
    return { assignments: assignments.map((item) => item.subjectOffering), cards: cards.map((card) => ({ ...card, subjects: card.subjects.filter((subject) => offeringIds.has(subject.subjectOfferingId)) })) };
  }

  async studentList(slug: string, user: AuthenticatedUser) {
    const { school, student } = await this.student(slug, user);
    const cards = await this.prisma.reportCard.findMany({ where: { schoolId: school.id, studentId: student.id, status: ReportCardStatus.PUBLISHED }, orderBy: { term: { startsOn: "desc" } }, include: this.cardInclude });
    return { school: { id: school.id, name: school.name }, student, cards };
  }

  async parentList(user: AuthenticatedUser) {
    if (!user.emailConfirmedAt) throw new ForbiddenException("Verify your email before viewing report cards.");
    const links = await this.prisma.guardianRelationship.findMany({ where: { status: "ACTIVE", guardianMembership: { authUserId: user.id, role: SchoolMembershipRole.PARENT, status: SchoolMembershipStatus.ACTIVE }, school: { status: SchoolStatus.ACTIVE } }, select: { schoolId: true, school: { select: { name: true, slug: true } }, studentId: true, permissions: true, student: { select: { firstName: true, lastName: true } } } });
    const visible = links.filter((link) => (link.permissions as Record<string, boolean>).academic === true);
    const children = await Promise.all(visible.map(async (link) => ({ school: link.school, studentId: link.studentId, student: link.student, cards: await this.prisma.reportCard.findMany({ where: { schoolId: link.schoolId, studentId: link.studentId, status: ReportCardStatus.PUBLISHED }, orderBy: { term: { startsOn: "desc" } }, include: this.cardInclude }) })));
    return { children };
  }

  private readonly cardInclude = { student: { select: { id: true, firstName: true, lastName: true, studentNumber: true } }, classArm: { select: { name: true, grade: { select: { name: true } }, campus: { select: { name: true } } } }, term: { select: { name: true, startsOn: true, endsOn: true, academicYear: { select: { name: true } } } }, subjects: { orderBy: { subjectOffering: { subject: { name: "asc" } } }, include: { subjectOffering: { select: { subject: { select: { name: true } } } } } } } as const;

  private async teacher(slug: string, user: AuthenticatedUser) {
    if (!user.emailConfirmedAt) throw new ForbiddenException("Verify your email before using this workspace.");
    const school = await this.prisma.school.findUnique({ where: { slug }, select: { id: true, name: true, slug: true, status: true } });
    if (!school || school.status === SchoolStatus.SUSPENDED) throw new NotFoundException("School not found.");
    if (school.status !== SchoolStatus.ACTIVE) throw new ForbiddenException("This school is not active.");
    const membership = await this.prisma.schoolMembership.findFirst({ where: { schoolId: school.id, authUserId: user.id, role: SchoolMembershipRole.TEACHER, status: SchoolMembershipStatus.ACTIVE }, select: { id: true } });
    if (!membership) throw new ForbiddenException("An active teacher membership is required.");
    return { school, membership };
  }

  private async student(slug: string, user: AuthenticatedUser) {
    if (!user.emailConfirmedAt) throw new ForbiddenException("Verify your email before using this workspace.");
    const school = await this.prisma.school.findUnique({ where: { slug }, select: { id: true, name: true, slug: true, status: true } });
    if (!school || school.status === SchoolStatus.SUSPENDED) throw new NotFoundException("School not found.");
    if (school.status !== SchoolStatus.ACTIVE) throw new ForbiddenException("This school is not active.");
    const membership = await this.prisma.schoolMembership.findFirst({ where: { schoolId: school.id, authUserId: user.id, role: SchoolMembershipRole.STUDENT, status: SchoolMembershipStatus.ACTIVE, student: { schoolId: school.id } }, select: { student: { select: { id: true, firstName: true, lastName: true, studentNumber: true } } } });
    if (!membership?.student) throw new ForbiddenException("An active student membership is required.");
    return { school, student: membership.student };
  }
}
