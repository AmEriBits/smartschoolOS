import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { AssessmentStatus, EnrollmentStatus, SchoolMembershipRole, SchoolMembershipStatus, SchoolStatus, TeacherAssignmentStatus } from "@prisma/client";
import type { AuthenticatedUser } from "../../auth/authenticated-user";
import { PrismaService } from "../../database/prisma.service";
import { authorizeSchoolAdmin } from "../schools/authorize-school-admin";
import type { CreateAssessmentDto, MarkAssessmentResultDto, ReplaceGradingScaleDto, SubmitAssessmentDto } from "./assessments.dto";

@Injectable()
export class AssessmentsService {
  constructor(private readonly prisma: PrismaService) {}

  async teacherList(slug: string, user: AuthenticatedUser) {
    const { school, membership } = await this.teacher(slug, user);
    const assignments = await this.prisma.teacherAssignment.findMany({
      where: { schoolId: school.id, teacherMembershipId: membership.id, status: TeacherAssignmentStatus.ACTIVE, subjectOffering: { schoolId: school.id }, OR: [{ placementId: null }, { placement: { cancelledAt: null, startsAt: { lte: new Date() }, status: "APPROVED", OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }] } }] },
      orderBy: [{ subjectOffering: { term: { startsOn: "desc" } } }, { subjectOffering: { subject: { name: "asc" } } }],
      include: {
        subjectOffering: {
          select: {
            id: true,
            subject: { select: { name: true } },
            classArm: { select: {
              id: true, name: true, grade: { select: { name: true } },
              studentEnrollments: {
                where: { schoolId: school.id, status: EnrollmentStatus.ACTIVE, student: { schoolId: school.id }, academicYear: { schoolId: school.id } },
                orderBy: [{ student: { lastName: "asc" } }, { student: { firstName: "asc" } }],
                select: { student: { select: { id: true, firstName: true, lastName: true, studentNumber: true } } },
              },
            } },
            term: { select: { name: true, academicYear: { select: { name: true } } } },
          },
        },
        assessments: {
          where: { schoolId: school.id }, orderBy: { createdAt: "desc" },
          include: { results: { select: { id: true, studentId: true, response: true, submittedAt: true, score: true, gradeLabel: true, feedback: true, markedAt: true, version: true } } },
        },
      },
    });
    return { school: { id: school.id, name: school.name, slug: school.slug }, assignments };
  }

  async create(slug: string, user: AuthenticatedUser, input: CreateAssessmentDto) {
    const { school, membership } = await this.teacher(slug, user);
    const assignment = await this.prisma.teacherAssignment.findFirst({ where: { id: input.assignmentId, schoolId: school.id, teacherMembershipId: membership.id, status: TeacherAssignmentStatus.ACTIVE, subjectOffering: { schoolId: school.id }, OR: [{ placementId: null }, { placement: { cancelledAt: null, startsAt: { lte: new Date() }, status: "APPROVED", OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }] } }] }, include: { subjectOffering: { select: { id: true } } } });
    if (!assignment) throw new NotFoundException("That active class assignment was not found.");
    const dueAt = input.dueAt ? new Date(input.dueAt) : null;
    if (dueAt && Number.isNaN(dueAt.getTime())) throw new BadRequestException("Enter a valid due date.");
    return this.prisma.$transaction(async (tx) => {
      const assessment = await tx.assessment.create({ data: { schoolId: school.id, teacherMembershipId: membership.id, teacherAssignmentId: assignment.id, subjectOfferingId: assignment.subjectOffering.id,
        kind: input.kind, title: input.title.trim(), instructions: input.instructions.trim(), maxScore: input.maxScore, dueAt } });
      await tx.auditEvent.create({ data: { actorAuthId: user.id, actorEmail: user.email, action: "assessment.created", entityType: "assessment", entityId: assessment.id, details: { schoolId: school.id, assignmentId: assignment.id } } });
      return assessment;
    });
  }

  async publish(slug: string, user: AuthenticatedUser, assessmentId: string) {
    const { school, membership } = await this.teacher(slug, user);
    const assessment = await this.prisma.assessment.findFirst({ where: { id: assessmentId, schoolId: school.id, teacherMembershipId: membership.id, teacherAssignment: { status: TeacherAssignmentStatus.ACTIVE, OR: [{ placementId: null }, { placement: { cancelledAt: null, startsAt: { lte: new Date() }, status: "APPROVED", OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }] } }] } } });
    if (!assessment) throw new NotFoundException("Assessment not found.");
    if (assessment.status === AssessmentStatus.PUBLISHED) throw new ConflictException("This assessment has already been shared.");
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.assessment.update({ where: { id: assessment.id }, data: { status: AssessmentStatus.PUBLISHED, publishedAt: new Date() } });
      await tx.auditEvent.create({ data: { actorAuthId: user.id, actorEmail: user.email, action: "assessment.published", entityType: "assessment", entityId: assessment.id, details: { schoolId: school.id } } });
      return updated;
    });
  }

  async mark(slug: string, user: AuthenticatedUser, assessmentId: string, studentId: string, input: MarkAssessmentResultDto) {
    const { school, membership } = await this.teacher(slug, user);
    const assessment = await this.prisma.assessment.findFirst({
      where: {
        id: assessmentId,
        schoolId: school.id,
        teacherMembershipId: membership.id,
        status: AssessmentStatus.PUBLISHED,
        teacherAssignment: {
          status: TeacherAssignmentStatus.ACTIVE,
          OR: [
            { placementId: null },
            { placement: { cancelledAt: null, startsAt: { lte: new Date() }, status: "APPROVED", OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }] } },
          ],
        },
      },
      include: { subjectOffering: { select: { classArmId: true, term: { select: { academicYearId: true } } } } },
    });
    if (!assessment) throw new NotFoundException("Published assessment not found.");
    const classEnrollment = await this.prisma.studentEnrollment.findFirst({ where: { schoolId: school.id, studentId, classArmId: assessment.subjectOffering.classArmId, academicYearId: assessment.subjectOffering.term.academicYearId, status: EnrollmentStatus.ACTIVE, student: { schoolId: school.id } }, select: { id: true } });
    if (!classEnrollment) throw new NotFoundException("Student is not on this assessment's active class roster.");
    if (input.score > assessment.maxScore) throw new BadRequestException(`Score cannot exceed ${assessment.maxScore}.`);
    const current = await this.prisma.assessmentResult.findUnique({ where: { assessmentId_studentId: { assessmentId, studentId } } });
    if ((current?.version ?? 0) !== input.version - 1) throw new ConflictException("This result changed since you opened it. Refresh before marking again.");
    const percent = Math.round((input.score / assessment.maxScore) * 100);
    const band = await this.prisma.gradingBand.findFirst({ where: { schoolId: school.id, minPercent: { lte: percent }, maxPercent: { gte: percent } }, orderBy: { displayOrder: "asc" }, select: { label: true } });
    if (!band) throw new ConflictException("The school administrator must configure the grading scale before results can be marked.");
    return this.prisma.$transaction(async (tx) => {
      const result = await tx.assessmentResult.upsert({ where: { assessmentId_studentId: { assessmentId, studentId } }, create: { schoolId: school.id, assessmentId, studentId, score: input.score, gradeLabel: band?.label ?? null, feedback: input.feedback?.trim() || null, markedAt: new Date(), markedByAuthId: user.id, version: 1 }, update: { score: input.score, gradeLabel: band?.label ?? null, feedback: input.feedback?.trim() || null, markedAt: new Date(), markedByAuthId: user.id, version: { increment: 1 } } });
      await tx.auditEvent.create({ data: { actorAuthId: user.id, actorEmail: user.email, action: current ? "assessment.result.corrected" : "assessment.result.marked", entityType: "assessment_result", entityId: result.id, details: { schoolId: school.id, assessmentId, studentId, score: input.score, version: result.version } } });
      return result;
    });
  }

  async studentList(slug: string, user: AuthenticatedUser) {
    const { school, student } = await this.student(slug, user);
    const enrollments = await this.prisma.studentEnrollment.findMany({ where: { schoolId: school.id, studentId: student.id, status: EnrollmentStatus.ACTIVE, student: { schoolId: school.id }, classArm: { schoolId: school.id }, academicYear: { schoolId: school.id } }, select: { classArmId: true, academicYearId: true } });
    const assessments = enrollments.length ? await this.prisma.assessment.findMany({
      where: { schoolId: school.id, status: AssessmentStatus.PUBLISHED, subjectOffering: { schoolId: school.id, OR: enrollments.map((e) => ({ classArmId: e.classArmId, term: { academicYearId: e.academicYearId } })) } },
      orderBy: [{ dueAt: "asc" }, { publishedAt: "desc" }],
      include: {
        subjectOffering: { select: { subject: { select: { name: true } }, classArm: { select: { name: true, grade: { select: { name: true } } } }, term: { select: { name: true, academicYear: { select: { name: true } } } } } },
        results: { where: { studentId: student.id }, take: 1, select: { id: true, response: true, submittedAt: true, score: true, gradeLabel: true, feedback: true, markedAt: true, version: true } },
      },
    }) : [];
    return { school: { id: school.id, name: school.name, slug: school.slug }, student, assessments: assessments.map(({ results, ...a }) => ({ ...a, result: results[0] ?? null })) };
  }

  async submit(slug: string, user: AuthenticatedUser, assessmentId: string, input: SubmitAssessmentDto) {
    const { school, student } = await this.student(slug, user);
    const assessment = await this.prisma.assessment.findFirst({ where: { id: assessmentId, schoolId: school.id, status: AssessmentStatus.PUBLISHED, subjectOffering: { schoolId: school.id, classArm: { studentEnrollments: { some: { schoolId: school.id, studentId: student.id, status: EnrollmentStatus.ACTIVE } } } } } });
    if (!assessment) throw new NotFoundException("Published assessment not found for your active class.");
    if (assessment.dueAt && assessment.dueAt < new Date()) throw new ConflictException("The submission deadline has passed. Contact your teacher if you need an extension.");
    if (await this.prisma.assessmentResult.findUnique({ where: { assessmentId_studentId: { assessmentId, studentId: student.id } } })) throw new ConflictException("A response has already been recorded for this assessment.");
    try {
      return await this.prisma.$transaction(async (tx) => {
        const result = await tx.assessmentResult.create({ data: { schoolId: school.id, assessmentId, studentId: student.id, response: input.response.trim(), submittedAt: new Date() } });
        await tx.auditEvent.create({ data: { actorAuthId: user.id, actorEmail: user.email, action: "assessment.response.submitted", entityType: "assessment_result", entityId: result.id, details: { schoolId: school.id, assessmentId } } });
        return result;
      });
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "P2002") throw new ConflictException("A response has already been recorded for this assessment.");
      throw error;
    }
  }

  async parentList(user: AuthenticatedUser) {
    if (!user.emailConfirmedAt) throw new ForbiddenException("Verify your email before viewing student results.");
    const links = await this.prisma.guardianRelationship.findMany({ where: { status: "ACTIVE", guardianMembership: { authUserId: user.id, role: SchoolMembershipRole.PARENT, status: SchoolMembershipStatus.ACTIVE }, school: { status: SchoolStatus.ACTIVE } }, select: { school: { select: { id: true, name: true, slug: true } }, studentId: true, permissions: true, student: { select: { firstName: true, lastName: true } } } });
    const visible = links.filter((link) => (link.permissions as Record<string, boolean>).academic === true);
    const children = await Promise.all(visible.map(async (link) => {
      const rows = await this.prisma.assessment.findMany({
        where: { schoolId: link.school.id, status: AssessmentStatus.PUBLISHED, subjectOffering: { schoolId: link.school.id, classArm: { studentEnrollments: { some: { schoolId: link.school.id, studentId: link.studentId, status: EnrollmentStatus.ACTIVE } } } } },
        orderBy: [{ dueAt: "asc" }, { publishedAt: "desc" }],
        include: {
          subjectOffering: { select: { subject: { select: { name: true } }, classArm: { select: { name: true, grade: { select: { name: true } } } }, term: { select: { name: true, academicYear: { select: { name: true } } } } } },
          results: { where: { studentId: link.studentId }, take: 1, select: { score: true, gradeLabel: true, feedback: true, markedAt: true, submittedAt: true } },
        },
      });
      return { school: link.school, studentId: link.studentId, student: link.student, assessments: rows.map(({ results, ...a }) => ({ ...a, result: results[0] ?? null })) };
    }));
    return { children };
  }

  async adminList(slug: string, user: AuthenticatedUser) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, user);
    const [bands, assessments] = await Promise.all([
      this.prisma.gradingBand.findMany({ where: { schoolId: school.id }, orderBy: { displayOrder: "asc" } }),
      this.prisma.assessment.findMany({ where: { schoolId: school.id }, orderBy: { createdAt: "desc" }, take: 100, include: {
        subjectOffering: { select: { subject: { select: { name: true } }, classArm: { select: { name: true, grade: { select: { name: true } } } }, term: { select: { name: true, academicYear: { select: { name: true } } } } } },
        results: { select: { score: true, submittedAt: true, markedAt: true } },
      } }),
    ]);
    return { school: { id: school.id, name: school.name, slug: school.slug }, bands, assessments: assessments.map(({ results, ...a }) => ({ ...a, summary: { submissions: results.filter((r) => r.submittedAt).length, marked: results.filter((r) => r.markedAt).length, average: results.filter((r) => r.score !== null).length ? Math.round(results.reduce((sum, r) => sum + (r.score ?? 0), 0) / results.filter((r) => r.score !== null).length) : null } })) };
  }

  async replaceGradingScale(slug: string, user: AuthenticatedUser, input: ReplaceGradingScaleDto) {
    const school = await authorizeSchoolAdmin(this.prisma, slug, user);
    const bands = input.bands.map((band) => ({ ...band, label: band.label.trim() }));
    if (bands.some((b) => b.minPercent > b.maxPercent)) throw new BadRequestException("Each grade band must have a minimum at or below its maximum.");
    const sorted = [...bands].sort((a, b) => a.minPercent - b.minPercent);
    if (sorted[0]?.minPercent !== 0 || sorted.at(-1)?.maxPercent !== 100 || sorted.some((band, index) => index > 0 && sorted[index - 1]!.maxPercent + 1 !== band.minPercent)) throw new BadRequestException("Grade ranges must cover 0–100 without gaps or overlaps.");
    return this.prisma.$transaction(async (tx) => {
      await tx.gradingBand.deleteMany({ where: { schoolId: school.id } });
      const created = await Promise.all(bands.map((band, index) => tx.gradingBand.create({ data: { schoolId: school.id, label: band.label, minPercent: band.minPercent, maxPercent: band.maxPercent, displayOrder: index + 1 } })));
      await tx.auditEvent.create({ data: { actorAuthId: user.id, actorEmail: user.email, action: "assessment.grading_scale.updated", entityType: "school", entityId: school.id, details: { schoolId: school.id, bands: bands.length } } });
      return created;
    });
  }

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
    const membership = await this.prisma.schoolMembership.findFirst({ where: { schoolId: school.id, authUserId: user.id, role: SchoolMembershipRole.STUDENT, status: SchoolMembershipStatus.ACTIVE, student: { schoolId: school.id } }, select: { id: true, student: { select: { id: true, firstName: true, lastName: true, studentNumber: true } } } });
    if (!membership?.student) throw new ForbiddenException("An active student membership is required.");
    return { school, student: membership.student };
  }
}
