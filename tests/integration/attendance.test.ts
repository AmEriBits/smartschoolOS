import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PrismaClient } from "@prisma/client";
import { AttendanceService } from "../../apps/api/src/modules/school-setup/attendance.service";
import { ExternalTransfersService } from "../../apps/api/src/modules/school-setup/external-transfers.service";
import { FamilyInboxService } from "../../apps/api/src/modules/school-setup/family-inbox.service";
import { PlacementRenewalsService } from "../../apps/api/src/modules/schools/placement-renewals.service";
import { AiTeachingService } from "../../apps/api/src/modules/school-setup/ai-teaching.service";
import { LessonPlannerService } from "../../apps/api/src/modules/school-setup/lesson-planner.service";
import { StudentWorkspaceService } from "../../apps/api/src/modules/school-setup/student-workspace.service";
import { CurriculumService } from "../../apps/api/src/modules/school-setup/curriculum.service";
import { ParentWorkspaceService } from "../../apps/api/src/modules/school-setup/parent-workspace.service";
import { TimetableService } from "../../apps/api/src/modules/school-setup/timetable.service";
import { TeacherWorkspaceService } from "../../apps/api/src/modules/school-setup/teacher-workspace.service";

const url = process.env.ATTENDANCE_TEST_DATABASE_URL;
if (!url || !["localhost", "127.0.0.1"].includes(new URL(url).hostname) ||
    new URL(url).pathname !== "/attendance_test") {
  throw new Error("Set ATTENDANCE_TEST_DATABASE_URL to a migrated local attendance_test database.");
}
const db = new PrismaClient({ datasourceUrl: url });
const teachers = new TeacherWorkspaceService(db as never);
const timetable = new TimetableService(db as never, teachers, null as never, null as never);
const attendance = new AttendanceService(db as never, teachers, timetable);
const user = () => ({ id: randomUUID(), email: `test-${randomUUID()}@example.test`, emailConfirmedAt: "2026-01-01" });
const teacher = user(), admin = user(), parent = user();
let slug: string, assignmentId: string, studentId: string, otherStudentId: string, markId: string, sessionId: string;
let schoolId: string, classId: string, yearId: string, subjectId: string;

beforeAll(async () => {
  const suffix = randomUUID();
  const org = await db.organisation.create({ data: { name: "Attendance test", slug: suffix } });
  slug = suffix;
  const school = await db.school.create({ data: { organisationId: org.id, name: "Test school", slug,
    schoolCode: suffix, location: "Test", schoolType: "Primary", status: "ACTIVE" } });
  async function member(person: ReturnType<typeof user>, role: "TEACHER" | "SCHOOL_ADMIN" | "PARENT", permission: string) {
    const r = await db.role.upsert({ where: { code: role }, update: {}, create: { code: role, name: role, scope: "SCHOOL" } });
    const p = await db.permission.upsert({ where: { code: permission }, update: {}, create: { code: permission, description: permission } });
    await db.rolePermission.upsert({ where: { roleId_permissionId: { roleId: r.id, permissionId: p.id } }, update: {}, create: { roleId: r.id, permissionId: p.id } });
    return db.schoolMembership.create({ data: { schoolId: school.id, authUserId: person.id, email: person.email,
      role, status: "ACTIVE", roleAssignments: { create: { roleId: r.id } } } });
  }
  const teacherMember = await member(teacher, "TEACHER", "teaching.workspace.access");
  await member(admin, "SCHOOL_ADMIN", "school.manage");
  const parentMember = await member(parent, "PARENT", "guardian.child.read");
  schoolId = school.id;
  const campus = await db.campus.create({ data: { schoolId: school.id, name: "Main" } });
  const year = await db.academicYear.create({ data: { schoolId: school.id, name: "Year",
    startsOn: new Date("2026-01-01"), endsOn: new Date("2026-12-31") } });
  yearId = year.id;
  const term = await db.term.create({ data: { academicYearId: year.id, name: "Term", order: 1,
    startsOn: new Date("2026-01-01"), endsOn: new Date("2026-12-31") } });
  const grade = await db.grade.create({ data: { schoolId: school.id, name: "Grade" } });
  const arm = await db.classArm.create({ data: { schoolId: school.id, campusId: campus.id,
    academicYearId: year.id, gradeId: grade.id, name: "A" } });
  classId = arm.id;
  const subject = await db.subject.create({ data: { schoolId: school.id, name: "Mathematics" } });
  subjectId = subject.id;
  const offering = await db.subjectOffering.create({ data: { schoolId: school.id, classArmId: arm.id, subjectId: subject.id, termId: term.id } });
  const assignment = await db.teacherAssignment.create({ data: { schoolId: school.id, teacherMembershipId: teacherMember.id, subjectOfferingId: offering.id } });
  assignmentId = assignment.id;
  for (const name of ["First", "Second"]) {
    const student = await db.student.create({ data: { schoolId: school.id, firstName: name, lastName: "Student" } });
    await db.studentEnrollment.create({ data: { schoolId: school.id, studentId: student.id, classArmId: arm.id, academicYearId: year.id } });
    if (name === "First") {
      studentId = student.id;
      await db.guardianRelationship.create({ data: { schoolId: school.id, studentId: student.id, guardianMembershipId: parentMember.id,
        relationship: "Parent", status: "ACTIVE", permissions: { academic: true, communication: true } } });
    } else otherStudentId = student.id;
  }
});
afterAll(async () => { await db.$disconnect(); });

describe("attendance register lifecycle", () => {
  it("submits daily attendance and queues a family update", async () => {
    const sheet = await attendance.teacherSheet(slug, assignmentId, teacher, "2026-12-10", "DAILY", 0);
    expect(sheet.roster).toHaveLength(2);
    const result = await attendance.submit(slug, assignmentId, teacher, { date: "2026-12-10", kind: "DAILY", period: 0,
      marks: [{ studentId, status: "ABSENT" }, { studentId: otherStudentId, status: "PRESENT" }] });
    sessionId = result.id;
    markId = result.marks.find(m => m.studentId === studentId)!.id;
    expect(await db.studentFamilyUpdate.count({ where: { studentId, kind: "ATTENDANCE" } })).toBe(1);
    expect(await db.notificationEmail.count({ where: { recipient: parent.email } })).toBe(1);
  });
  it("rejects duplicate submissions and records lessons independently", async () => {
    const input = { date: "2026-12-10", kind: "DAILY" as const, period: 0,
      marks: [{ studentId, status: "PRESENT" as const }, { studentId: otherStudentId, status: "PRESENT" as const }] };
    await expect(attendance.submit(slug, assignmentId, teacher, input)).rejects.toThrow("already been submitted");
    const lesson = await attendance.submit(slug, assignmentId, teacher, { ...input, kind: "LESSON", period: 2 });
    expect(lesson.id).not.toBe(sessionId);
    const summary = await attendance.adminSummary(slug, admin, "2026-12-10");
    expect(summary.counts.DAILY.ABSENT).toBe(1);
    expect(summary.counts.LESSON.PRESENT).toBe(2);
  });
  it("shows linked children and records corrections with history", async () => {
    const family = await attendance.family(parent);
    expect(family.map(c => c.studentId)).toEqual([studentId]);
    const correction = await attendance.correct(slug, admin, markId, { status: "PRESENT", version: 1, reason: "Register corrected" });
    expect(correction.version).toBe(2);
    const history = await attendance.history(slug, admin, sessionId);
    expect(history.map(e => e.action)).toContain("attendance.corrected");
    expect(await db.studentFamilyUpdate.count({ where: { studentId, kind: "ATTENDANCE_CORRECTION" } })).toBe(1);
    await expect(attendance.correct(slug, admin, markId, { status: "LATE", version: 1, reason: "Stale edit" })).rejects.toThrow("changed");
  });
  it("publishes a grade syllabus and tracks coverage for its class", async () => {
    const curriculum = new CurriculumService(db as never, teachers, null as never, new ParentWorkspaceService(db as never));
    const arm = await db.classArm.findUniqueOrThrow({ where: { id: classId } });
    const term = await db.term.findFirstOrThrow({ where: { academicYearId: yearId, name: "Term" } });
    const input = { gradeId: arm.gradeId, subjectId, termId: term.id, title: "Mathematics syllabus",
      overview: "Term overview", topics: [{ title: "Fractions", objectives: "Compare fractions" }] };
    const plan = await curriculum.create(slug, admin, input);
    await expect(curriculum.create(slug, admin, input)).rejects.toThrow("already exists");
    expect(await curriculum.teacher(slug, teacher)).toHaveLength(0);
    await curriculum.publish(slug, plan.id, admin, plan.revision);
    const views = await curriculum.teacher(slug, teacher);
    expect(views[0].topics[0].status).toBe("NOT_STARTED");
    await curriculum.coverage(slug, assignmentId, views[0].topics[0].id, teacher, { status: "COVERED", notes: "Completed" });
    const family = await curriculum.parent(parent);
    expect(family[0].plans[0].topics[0]).toMatchObject({ status: "COVERED" });
    expect(family[0].plans[0].topics[0]).not.toHaveProperty("notes");
    await expect(curriculum.update(slug, plan.id, admin, { revision: 1, title: "Changed", overview: "", topics: [] })).rejects.toThrow("published");
  });

  it("shares lesson summaries and attachments while keeping teacher notes private", async () => {
    const studentWorkspace = new StudentWorkspaceService(db as never, null as never);
    const planner = new LessonPlannerService(db as never, teachers, studentWorkspace, null as never);
    const student = user();
    const role = await db.role.upsert({ where: { code: "STUDENT" }, update: {}, create: { code: "STUDENT", name: "Student", scope: "SCHOOL" } });
    const permission = await db.permission.upsert({ where: { code: "student.learning.access" }, update: {},
      create: { code: "student.learning.access", description: "Student learning" } });
    await db.rolePermission.upsert({ where: { roleId_permissionId: { roleId: role.id, permissionId: permission.id } },
      update: {}, create: { roleId: role.id, permissionId: permission.id } });
    await db.schoolMembership.create({ data: { schoolId, authUserId: student.id, email: student.email, role: "STUDENT",
      status: "ACTIVE", studentId: otherStudentId, roleAssignments: { create: { roleId: role.id } } } });
    const owner = await db.schoolMembership.findFirstOrThrow({ where: { schoolId, authUserId: teacher.id } });
    const resource = await db.teachingResource.create({ data: { schoolId, ownerId: owner.id, name: "worksheet.pdf",
      objectPath: randomUUID(), contentType: "application/pdf", sizeBytes: 123, status: "AVAILABLE" } });
    const topic = await db.curriculumTopic.findFirstOrThrow({ where: { plan: { schoolId, status: "PUBLISHED" } } });
    const input = { assignmentId, topicId: topic.id, title: "Fractions lesson", objectives: "Compare fractions",
      teacherNotes: "Private preparation", studentSummary: "Read the worksheet", durationMinutes: 45,
      status: "READY" as const, shared: false, resourceIds: [resource.id] };
    const lesson = await planner.create(slug, teacher, input);
    expect(await planner.studentWorkspace(slug, student)).toHaveLength(0);
    await planner.update(slug, lesson.id, teacher, { ...input, shared: true, revision: lesson.revision });
    const shared = await planner.studentWorkspace(slug, student);
    expect(shared[0]).toMatchObject({ title: "Fractions lesson", resources: [{ resource: { id: resource.id } }] });
    expect(shared[0]).not.toHaveProperty("teacherNotes");
    await expect(planner.update(slug, lesson.id, teacher, { ...input, revision: lesson.revision })).rejects.toThrow("changed");
  });

  it("generates a teaching draft and tracks the daily allowance", async () => {
    const topic = await db.curriculumTopic.findFirstOrThrow({ where: { plan: { schoolId, status: "PUBLISHED" } } });
    const config = { get: (key: string) => key === "OPENAI_API_KEY" ? "test-key" : key === "AI_TEACHING_DAILY_LIMIT" ? "1" : undefined };
    const ai = new AiTeachingService(db as never, teachers, config as never);
    const proposal = { title: "Fractions", objectives: "Compare", studentSummary: "Compare fractions",
      teacherNotes: "Use diagrams", questions: [] };
    const provider = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: "completed",
      output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(proposal) }] }],
      usage: { input_tokens: 30, output_tokens: 40 } }), { status: 200 }));
    vi.stubGlobal("fetch", provider);
    try {
      const input = { assignmentId, topicId: topic.id, kind: "LESSON" as const, instructions: "Use examples" };
      expect((await ai.generate(slug, teacher, input)).proposal).toEqual(proposal);
      await expect(ai.generate(slug, teacher, input)).rejects.toThrow("limit");
      expect(provider).toHaveBeenCalledTimes(1);
      expect((await ai.usage(slug, teacher)).used).toBe(1);
    } finally { vi.unstubAllGlobals(); }
  });

  it("accepts a cross-organisation transfer after family acknowledgement and releases a snapshot", async () => {
    const external = new ExternalTransfersService(db as never);
    const inbox = new FamilyInboxService(db as never);
    const receiver = user();
    const suffix = randomUUID();
    const org = await db.organisation.create({ data: { name: "Receiving organisation", slug: suffix } });
    const school = await db.school.create({ data: { organisationId: org.id, name: "Receiving school", slug: suffix,
      schoolCode: suffix, location: "Test", schoolType: "Primary", status: "ACTIVE", discoverable: true } });
    const role = await db.role.findUniqueOrThrow({ where: { code: "SCHOOL_ADMIN" } });
    await db.schoolMembership.create({ data: { schoolId: school.id, authUserId: receiver.id, email: receiver.email,
      role: "SCHOOL_ADMIN", status: "ACTIVE", roleAssignments: { create: { roleId: role.id } } } });
    const campus = await db.campus.create({ data: { schoolId: school.id, name: "Main" } });
    const year = await db.academicYear.create({ data: { schoolId: school.id, name: "Year", status: "ACTIVE",
      startsOn: new Date("2026-01-01"), endsOn: new Date("2027-12-31") } });
    const grade = await db.grade.create({ data: { schoolId: school.id, name: "Grade" } });
    const arm = await db.classArm.create({ data: { schoolId: school.id, campusId: campus.id, academicYearId: year.id, gradeId: grade.id, name: "A" } });
    await external.setPolicy(slug, admin, true);
    const subscription = await db.familyPushSubscription.create({ data: { authUserId: parent.id,
      endpoint: `https://fcm.googleapis.com/fcm/send/test-${suffix}`, p256dh: "test", auth: "test" } });
    const request = await external.request(slug, admin, { studentId, destinationSchoolId: school.id, reason: "Family relocation" });
    expect(await db.familyPushDelivery.count({ where: { subscriptionId: subscription.id } })).toBe(1);
    await expect(external.complete(slug, admin, request.id, "Approved release")).rejects.toThrow();
    await external.accept(suffix, receiver, request.id, arm.id, "Class placement accepted");
    await expect(external.complete(slug, admin, request.id, "Approved release")).rejects.toThrow("acknowledge");
    const update = await db.studentFamilyUpdate.findFirstOrThrow({ where: { externalTransferId: request.id } });
    await inbox.respond(parent, update.id, "acknowledge");
    await external.complete(slug, admin, request.id, "Approved release");
    const report = await external.savedReport(suffix, receiver, request.id);
    expect(report).toMatchObject({ student: { firstName: "First" }, attendance: expect.any(Array) });
    expect(await db.studentEnrollment.count({ where: { schoolId: school.id, status: "ACTIVE" } })).toBe(1);
    await expect(external.complete(slug, admin, request.id, "Approved release")).rejects.toThrow();
  });

  it("generates a scheduled next-term placement for review", async () => {
    const renewals = new PlacementRenewalsService(db as never);
    const now = Date.now(), day = 86400000;
    const date = (offset: number) => new Date(now + offset * day);
    const first = await db.term.create({ data: { academicYearId: yearId, name: "Current renewal term", order: 2, startsOn: date(-2), endsOn: date(2) } });
    const next = await db.term.create({ data: { academicYearId: yearId, name: "Next renewal term", order: 3, startsOn: date(10), endsOn: date(30) } });
    const a = await db.subjectOffering.create({ data: { schoolId, classArmId: classId, subjectId, termId: first.id } });
    const b = await db.subjectOffering.create({ data: { schoolId, classArmId: classId, subjectId, termId: next.id } });
    const member = await db.schoolMembership.findFirstOrThrow({ where: { schoolId, authUserId: teacher.id } });
    const placement = await db.teacherPlacement.create({ data: { schoolId, teacherMembershipId: member.id,
      subjectOfferingId: a.id, startsAt: date(-2), endsAt: date(3), kind: "TEMPORARY", status: "APPROVED",
      reason: "Temporary cover", createdByAuthId: admin.id } });
    const rule = await renewals.create(slug, admin, placement.id, b.id);
    await db.teacherPlacementRenewal.update({ where: { id: rule.id }, data: { dueAt: date(-1) } });
    expect((await renewals.executeDue()).generated).toBe(1);
    const saved = await db.teacherPlacementRenewal.findUniqueOrThrow({ where: { id: rule.id } });
    expect(await db.teacherPlacement.findUnique({ where: { id: saved.generatedPlacementId! } })).toMatchObject({ status: "PENDING", subjectOfferingId: b.id });
    expect((await renewals.executeDue()).generated).toBe(0);
  });
  it("publishes a clash-free timetable and opens a dated substitute register", async () => {
    const term = await db.term.findFirstOrThrow({ where: { academicYearId: yearId, name: "Term" } });
    const original = await db.teacherAssignment.findUniqueOrThrow({ where: { id: assignmentId } });
    const substitute = user();
    const role = await db.role.findUniqueOrThrow({ where: { code: "TEACHER" } });
    const member = await db.schoolMembership.create({ data: { schoolId, authUserId: substitute.id, email: substitute.email,
      role: "TEACHER", status: "ACTIVE", roleAssignments: { create: { roleId: role.id } } } });
    const cover = await db.teacherAssignment.create({ data: { schoolId, teacherMembershipId: member.id, subjectOfferingId: original.subjectOfferingId } });
    const period = { id: randomUUID(), name: "Period 3", start: "10:00", end: "10:45", number: 3 };
    const entry = { id: randomUUID(), periodId: period.id, assignmentId, day: 1, room: "Room 1" };
    const draft = { revision: 0, periods: [period], entries: [entry], covers: [{ entryId: entry.id, date: "2026-12-14", assignmentId: cover.id }] };
    await expect(timetable.save(slug, term.id, admin, { ...draft, entries: [entry, { ...entry, id: randomUUID() }] })).rejects.toThrow("already booked");
    const saved = await timetable.save(slug, term.id, admin, draft);
    const published = await timetable.publish(slug, term.id, admin, saved.revision);
    expect(published.publishedAt).toBeTruthy();
    const view = await timetable.teacherView(slug, substitute);
    expect(view[0]).toMatchObject({ id: entry.id, assignedToViewer: false, coverDatesForViewer: ["2026-12-14"] });
    const sheet = await attendance.teacherSheet(slug, assignmentId, substitute, "2026-12-14", "LESSON", 3, entry.id);
    expect(sheet.roster.length).toBeGreaterThan(0);
    await expect(attendance.teacherSheet(slug, assignmentId, substitute, "2026-12-21", "LESSON", 3, entry.id)).rejects.toThrow();
    await timetable.save(slug, term.id, admin, { ...draft, revision: published.revision, entries: [], covers: [] });
    expect((await timetable.teacherView(slug, teacher))[0].id).toBe(entry.id);
  });

});
