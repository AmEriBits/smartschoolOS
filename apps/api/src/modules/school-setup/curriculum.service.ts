import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { CurriculumStatus, EnrollmentStatus, Prisma, TeacherAssignmentStatus } from "@prisma/client";
import type { AuthenticatedUser } from "../../auth/authenticated-user";
import { PrismaService } from "../../database/prisma.service";
import { authorizeSchoolAdmin } from "../schools/authorize-school-admin";
import { TeacherWorkspaceService } from "./teacher-workspace.service";
import { StudentWorkspaceService } from "./student-workspace.service";
import { ParentWorkspaceService } from "./parent-workspace.service";
import type { CreateCurriculumDto, CoverageDto, UpdateCurriculumDto } from "./curriculum.dto";

const topicOrder = { orderBy: { sequence: "asc" as const } };
@Injectable()
export class CurriculumService {
  constructor(private readonly db: PrismaService, private readonly teachers: TeacherWorkspaceService,
    private readonly students: StudentWorkspaceService, private readonly parents: ParentWorkspaceService) {}

  async admin(slug: string, user: AuthenticatedUser) {
    const school = await authorizeSchoolAdmin(this.db, slug, user);
    const [grades, subjects, terms, plans, offerings] = await Promise.all([
      this.db.grade.findMany({ where: { schoolId: school.id }, orderBy: { displayOrder: "asc" } }),
      this.db.subject.findMany({ where: { schoolId: school.id }, orderBy: { name: "asc" } }),
      this.db.term.findMany({ where: { academicYear: { schoolId: school.id } }, include: { academicYear: true }, orderBy: { startsOn: "desc" } }),
      this.db.curriculumPlan.findMany({ where: { schoolId: school.id }, include: {
        grade: true, subject: true, term: true, topics: { ...topicOrder, include: {
          coverage: { include: { offering: { include: { classArm: { include: { campus: true } } } } } },
        } },
      }, orderBy: { updatedAt: "desc" } }),
      this.db.subjectOffering.findMany({ where: { schoolId: school.id }, select: { id: true, subjectId: true, termId: true,
        classArm: { select: { gradeId: true, name: true, campus: { select: { name: true } } } } } }),
    ]);
    return { grades, subjects, terms, plans, offerings };
  }

  async create(slug: string, user: AuthenticatedUser, input: CreateCurriculumDto) {
    const school = await authorizeSchoolAdmin(this.db, slug, user);
    const [grade, subject, term] = await Promise.all([
      this.db.grade.findFirst({ where: { id: input.gradeId, schoolId: school.id } }),
      this.db.subject.findFirst({ where: { id: input.subjectId, schoolId: school.id } }),
      this.db.term.findFirst({ where: { id: input.termId, academicYear: { schoolId: school.id } } }),
    ]);
    if (!grade || !subject || !term) throw new BadRequestException("Choose a grade, subject and term from this school.");
    try {
      return await this.db.curriculumPlan.create({ data: { schoolId: school.id, gradeId: grade.id, subjectId: subject.id,
        termId: term.id, title: input.title, overview: input.overview,
        topics: { create: input.topics.map((t, sequence) => ({ ...t, sequence })) } } });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") throw new ConflictException("A curriculum already exists for this grade, subject and term.");
      throw e;
    }
  }

  async update(slug: string, id: string, user: AuthenticatedUser, input: UpdateCurriculumDto) {
    const school = await authorizeSchoolAdmin(this.db, slug, user);
    return this.db.$transaction(async tx => {
      const changed = await tx.curriculumPlan.updateMany({ where: { id, schoolId: school.id, status: "DRAFT", revision: input.revision },
        data: { title: input.title, overview: input.overview, revision: { increment: 1 } } });
      if (!changed.count) throw new ConflictException("This draft changed or was published. Reload before editing.");
      await tx.curriculumTopic.deleteMany({ where: { planId: id } });
      if (input.topics.length) await tx.curriculumTopic.createMany({ data: input.topics.map((t, sequence) => ({ ...t, planId: id, sequence })) });
      return tx.curriculumPlan.findUniqueOrThrow({ where: { id } });
    });
  }

  async publish(slug: string, id: string, user: AuthenticatedUser, revision: number) {
    const school = await authorizeSchoolAdmin(this.db, slug, user);
    return this.db.$transaction(async tx => {
      const plan = await tx.curriculumPlan.findFirst({ where: { id, schoolId: school.id }, include: { topics: true } });
      if (!plan) throw new NotFoundException("Curriculum not found.");
      if (plan.revision !== revision || plan.status !== "DRAFT") throw new ConflictException("Reload the curriculum before publishing.");
      if (!plan.topics.length) throw new BadRequestException("Add at least one topic before publishing.");
      const changed = await tx.curriculumPlan.updateMany({ where: { id, schoolId: school.id, status: "DRAFT", revision },
        data: { status: "PUBLISHED", revision: { increment: 1 } } });
      if (!changed.count) throw new ConflictException("Reload the curriculum before publishing.");
      await tx.auditEvent.create({ data: { actorAuthId: user.id, actorEmail: user.email, action: "curriculum.published",
        entityType: "curriculum_plan", entityId: id, details: { schoolId: school.id } } });
      return tx.curriculumPlan.findUniqueOrThrow({ where: { id } });
    });
  }

  private async forOfferings(schoolId: string, offeringIds: string[], includeNotes: boolean) {
    const offerings = await this.db.subjectOffering.findMany({ where: { schoolId, id: { in: offeringIds } },
      include: { subject: true, term: true, classArm: { include: { grade: true, campus: true } } } });
    if (!offerings.length) return [];
    const plans = await this.db.curriculumPlan.findMany({ where: { schoolId, status: CurriculumStatus.PUBLISHED,
      OR: offerings.map(o => ({ gradeId: o.classArm.gradeId, subjectId: o.subjectId, termId: o.termId })) },
      include: { topics: { ...topicOrder, include: { coverage: { where: { offeringId: { in: offeringIds } } } } } } });
    return offerings.flatMap(o => {
      const p = plans.find(x => x.gradeId === o.classArm.gradeId && x.subjectId === o.subjectId && x.termId === o.termId);
      if (!p) return [];
      return [{ id: p.id, offeringId: o.id, title: p.title, overview: p.overview, subject: o.subject.name,
        className: o.classArm.grade.name + " " + o.classArm.name, campus: o.classArm.campus.name, term: o.term.name,
        topics: p.topics.map(t => {
          const c = t.coverage.find(x => x.offeringId === o.id);
          return { id: t.id, title: t.title, objectives: t.objectives, sequence: t.sequence,
            status: c?.status ?? "NOT_STARTED", ...(includeNotes ? { notes: c?.notes ?? "" } : {}) };
        }) }];
    });
  }

  async teacher(slug: string, user: AuthenticatedUser) {
    const { school, membership } = await this.teachers.authorizeTeacher(slug, user);
    const assignments = await this.db.teacherAssignment.findMany({ where: { schoolId: school.id,
      teacherMembershipId: membership.id, status: TeacherAssignmentStatus.ACTIVE,
      OR: [{ placementId: null }, { placement: { cancelledAt: null, status: "APPROVED", startsAt: { lte: new Date() },
        OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }] } }] }, select: { id: true, subjectOfferingId: true } });
    const plans = await this.forOfferings(school.id, [...new Set(assignments.map(a => a.subjectOfferingId))], true);
    return plans.map(p => ({ ...p, assignmentId: assignments.find(a => a.subjectOfferingId === p.offeringId)!.id }));
  }

  async coverage(slug: string, assignmentId: string, topicId: string, user: AuthenticatedUser, input: CoverageDto) {
    const { school, membership } = await this.teachers.authorizeTeacher(slug, user);
    await this.teachers.findTeacherAssignment(school.id, membership.id, assignmentId);
    const assignment = await this.db.teacherAssignment.findUniqueOrThrow({ where: { id: assignmentId }, include: { subjectOffering: { include: { classArm: true } } } });
    const offering = assignment.subjectOffering;
    const topic = await this.db.curriculumTopic.findFirst({ where: { id: topicId, plan: { schoolId: school.id, status: "PUBLISHED",
      gradeId: offering.classArm.gradeId, subjectId: offering.subjectId, termId: offering.termId } } });
    if (!topic) throw new NotFoundException("Published topic not found for this assignment.");
    return this.db.$transaction(async tx => {
      const result = await tx.curriculumCoverage.upsert({ where: { topicId_offeringId: { topicId, offeringId: offering.id } },
        create: { topicId, offeringId: offering.id, status: input.status, notes: input.notes ?? "", updatedByAuthId: user.id },
        update: { status: input.status, notes: input.notes ?? "", updatedByAuthId: user.id } });
      await tx.auditEvent.create({ data: { actorAuthId: user.id, actorEmail: user.email, action: "curriculum.coverage.updated",
        entityType: "curriculum_topic", entityId: topicId, details: { schoolId: school.id, offeringId: offering.id, status: input.status } } });
      return result;
    });
  }

  async student(slug: string, user: AuthenticatedUser) {
    const workspace = await this.students.getWorkspace(slug, user);
    if (workspace.needsPasswordChange || !("classes" in workspace) || !workspace.classes) return [];
    const offerings = await this.db.subjectOffering.findMany({ where: { schoolId: workspace.school.id,
      classArmId: { in: workspace.classes.map(c => c.classArm.id) } }, select: { id: true } });
    return this.forOfferings(workspace.school.id, offerings.map(o => o.id), false);
  }

  async parent(user: AuthenticatedUser) {
    const workspace = await this.parents.getFamilyWorkspace(user);
    return Promise.all(workspace.children.filter(c => (c.permissions as Record<string, boolean>).academic).map(async c => {
      const enrollments = await this.db.studentEnrollment.findMany({ where: { schoolId: c.school.id, studentId: c.student.id,
        status: EnrollmentStatus.ACTIVE }, select: { classArmId: true } });
      const offerings = await this.db.subjectOffering.findMany({ where: { schoolId: c.school.id,
        classArmId: { in: enrollments.map(e => e.classArmId) } }, select: { id: true } });
      return { relationshipId: c.relationshipId, child: c.student.firstName + " " + c.student.lastName, school: c.school.name,
        plans: await this.forOfferings(c.school.id, offerings.map(o => o.id), false) };
    }));
  }
}
