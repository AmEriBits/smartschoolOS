import { randomUUID } from "node:crypto";
import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { LessonPlanStatus, Prisma } from "@prisma/client";
import type { AuthenticatedUser } from "../../auth/authenticated-user";
import { PrismaService } from "../../database/prisma.service";
import { TeacherWorkspaceService } from "./teacher-workspace.service";
import { StudentWorkspaceService } from "./student-workspace.service";
import { LessonStorageService } from "./lesson-storage.service";
import { attendanceDate } from "./attendance-date";
import type { LessonDraftDto, ResourceUploadDto, UpdateLessonDto } from "./lesson-planner.dto";

const resourceFields = { id: true, name: true, description: true, contentType: true, sizeBytes: true, status: true } as const;
@Injectable()
export class LessonPlannerService {
  constructor(private readonly db: PrismaService, private readonly teachers: TeacherWorkspaceService,
    private readonly students: StudentWorkspaceService, private readonly storage: LessonStorageService) {}

  private async teacher(slug: string, user: AuthenticatedUser) {
    return this.teachers.authorizeTeacher(slug, user);
  }
  async workspace(slug: string, user: AuthenticatedUser) {
    const { school, membership } = await this.teacher(slug, user);
    const assignments = await this.db.teacherAssignment.findMany({ where: { schoolId: school.id, teacherMembershipId: membership.id,
      status: "ACTIVE", OR: [{ placementId: null }, { placement: { cancelledAt: null, status: "APPROVED",
        startsAt: { lte: new Date() }, OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }] } }] },
      include: { subjectOffering: { include: { subject: true, term: true, classArm: { include: { grade: true } } } } } });
    const [lessons, resources] = await Promise.all([
      this.db.lessonPlan.findMany({ where: { schoolId: school.id, assignmentId: { in: assignments.map(a => a.id) } },
        include: { topic: true, resources: { include: { resource: { select: resourceFields } } } }, orderBy: { updatedAt: "desc" } }),
      this.db.teachingResource.findMany({ where: { schoolId: school.id, ownerId: membership.id, status: "AVAILABLE" },
        select: resourceFields, orderBy: { createdAt: "desc" } }),
    ]);
    const plans = await this.db.curriculumPlan.findMany({ where: { schoolId: school.id, status: "PUBLISHED",
      OR: assignments.map(a => ({ gradeId: a.subjectOffering.classArm.gradeId, subjectId: a.subjectOffering.subjectId,
        termId: a.subjectOffering.termId })) }, include: { topics: { orderBy: { sequence: "asc" } } } });
    return { assignments: assignments.map(a => ({ id: a.id, subject: a.subjectOffering.subject.name,
      className: a.subjectOffering.classArm.grade.name + " " + a.subjectOffering.classArm.name, term: a.subjectOffering.term.name,
      topics: plans.find(p => p.gradeId === a.subjectOffering.classArm.gradeId && p.subjectId === a.subjectOffering.subjectId &&
        p.termId === a.subjectOffering.termId)?.topics ?? [] })), lessons, resources };
  }

  private async validate(slug: string, user: AuthenticatedUser, input: LessonDraftDto) {
    const { school, membership } = await this.teacher(slug, user);
    await this.teachers.findTeacherAssignment(school.id, membership.id, input.assignmentId);
    const assignment = await this.db.teacherAssignment.findUniqueOrThrow({ where: { id: input.assignmentId },
      include: { subjectOffering: { include: { classArm: true, term: true } } } });
    const offering = assignment.subjectOffering;
    if (input.topicId && !await this.db.curriculumTopic.findFirst({ where: { id: input.topicId, plan: {
      schoolId: school.id, status: "PUBLISHED", gradeId: offering.classArm.gradeId, subjectId: offering.subjectId, termId: offering.termId } } }))
      throw new BadRequestException("Choose a published topic for this teaching assignment.");
    const lessonDate = input.lessonDate ? attendanceDate(input.lessonDate) : null;
    if (lessonDate && (lessonDate < offering.term.startsOn || lessonDate > offering.term.endsOn))
      throw new BadRequestException("Lesson date must be within the assigned term.");
    if (input.shared && (input.status === "DRAFT" || !input.studentSummary.trim()))
      throw new BadRequestException("Add a student summary and mark the lesson ready before sharing.");
    const ids = [...new Set(input.resourceIds)];
    const resources = await this.db.teachingResource.count({ where: { id: { in: ids }, schoolId: school.id,
      ownerId: membership.id, status: "AVAILABLE" } });
    if (resources !== ids.length || ids.length !== input.resourceIds.length) throw new BadRequestException("Choose available resources from your library.");
    return { school, lessonDate };
  }

  private fields(input: LessonDraftDto, lessonDate: Date | null) {
    return { assignmentId: input.assignmentId, topicId: input.topicId ?? null, title: input.title, objectives: input.objectives,
      teacherNotes: input.teacherNotes, studentSummary: input.studentSummary, lessonDate, durationMinutes: input.durationMinutes,
      status: input.status };
  }
  async create(slug: string, user: AuthenticatedUser, input: LessonDraftDto) {
    const { school, lessonDate } = await this.validate(slug, user, input);
    return this.db.lessonPlan.create({ data: { schoolId: school.id, ...this.fields(input, lessonDate),
      sharedAt: input.shared ? new Date() : null, resources: { create: input.resourceIds.map(resourceId => ({ resourceId })) } } });
  }
  async update(slug: string, id: string, user: AuthenticatedUser, input: UpdateLessonDto) {
    const { school, lessonDate } = await this.validate(slug, user, input);
    const { membership } = await this.teacher(slug, user);
    const existing = await this.db.lessonPlan.findFirst({ where: { id, schoolId: school.id, assignment: { teacherMembershipId: membership.id } } });
    if (!existing) throw new NotFoundException("Lesson plan not found.");
    if (existing.assignmentId !== input.assignmentId) throw new BadRequestException("Create a new lesson to change the teaching assignment.");
    return this.db.$transaction(async tx => {
      const changed = await tx.lessonPlan.updateMany({ where: { id, schoolId: school.id, revision: input.revision },
        data: { ...this.fields(input, lessonDate), sharedAt: input.shared ? existing.sharedAt ?? new Date() : null, revision: { increment: 1 } } });
      if (!changed.count) throw new ConflictException("The lesson changed. Reload before saving.");
      await tx.lessonResource.deleteMany({ where: { lessonId: id } });
      if (input.resourceIds.length) await tx.lessonResource.createMany({ data: input.resourceIds.map(resourceId => ({ lessonId: id, resourceId })) });
      return tx.lessonPlan.findUniqueOrThrow({ where: { id } });
    });
  }

  async prepareUpload(slug: string, user: AuthenticatedUser, input: ResourceUploadDto) {
    const { school, membership } = await this.teacher(slug, user);
    const { ext, contentType } = this.storage.fileType(input.name);
    const id = randomUUID();
    const objectPath = `${school.id}/${membership.id}/${id}.${ext}`;
    const token = await this.storage.upload(objectPath);
    await this.db.teachingResource.create({ data: { id, schoolId: school.id, ownerId: membership.id,
      name: input.name, description: input.description, sizeBytes: input.sizeBytes, contentType, objectPath } });
    return { id, path: objectPath, token, contentType, bucket: this.storage.bucketName() };
  }
  async finishUpload(slug: string, id: string, user: AuthenticatedUser) {
    const { school, membership } = await this.teacher(slug, user);
    const resource = await this.db.teachingResource.findFirst({ where: { id, schoolId: school.id, ownerId: membership.id } });
    if (!resource) throw new NotFoundException("Resource not found.");
    await this.storage.confirm(resource.objectPath, resource.sizeBytes, resource.contentType);
    return this.db.teachingResource.update({ where: { id }, data: { status: "AVAILABLE" }, select: resourceFields });
  }
  async teacherDownload(slug: string, id: string, user: AuthenticatedUser) {
    const { school, membership } = await this.teacher(slug, user);
    const r = await this.db.teachingResource.findFirst({ where: { id, schoolId: school.id, ownerId: membership.id, status: "AVAILABLE" } });
    if (!r) throw new NotFoundException("Resource not found.");
    return this.storage.download(r.objectPath, r.name);
  }
  async studentWorkspace(slug: string, user: AuthenticatedUser) {
    const workspace = await this.students.getWorkspace(slug, user);
    if (workspace.needsPasswordChange || !("classes" in workspace) || !workspace.classes) return [];
    const lessons = await this.db.lessonPlan.findMany({ where: { schoolId: workspace.school.id, sharedAt: { not: null },
      assignment: { subjectOffering: { classArmId: { in: workspace.classes.map(c => c.classArm.id) } } } },
      select: { id: true, title: true, objectives: true, studentSummary: true, lessonDate: true, durationMinutes: true,
        assignment: { select: { subjectOffering: { select: { subject: { select: { name: true } }, classArm: { select: { name: true } } } } } },
        resources: { where: { resource: { status: "AVAILABLE" } }, select: { resource: { select: resourceFields } } } },
      orderBy: { lessonDate: "desc" } });
    return lessons;
  }
  async studentDownload(slug: string, id: string, user: AuthenticatedUser) {
    const workspace = await this.students.getWorkspace(slug, user);
    if (workspace.needsPasswordChange || !("classes" in workspace) || !workspace.classes) throw new NotFoundException("Resource not found.");
    const r = await this.db.teachingResource.findFirst({ where: { id, schoolId: workspace.school.id, status: "AVAILABLE",
      lessons: { some: { lesson: { sharedAt: { not: null }, assignment: { subjectOffering: {
        classArmId: { in: workspace.classes.map(c => c.classArm.id) } } } } } } } });
    if (!r) throw new NotFoundException("Resource not found.");
    return this.storage.download(r.objectPath, r.name);
  }
}
