import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { SupabaseAuthService } from "../dist/auth/supabase-auth.service.js";
import { SchoolTransfersService } from "../dist/modules/schools/school-transfers.service.js";
import { TeacherPlacementsService } from "../dist/modules/schools/teacher-placements.service.js";
import { DisciplineCasesService } from "../dist/modules/school-setup/discipline-cases.service.js";
import { FamilyInboxService } from "../dist/modules/school-setup/family-inbox.service.js";

const url = new URL(process.env.DATABASE_URL ?? "");
assert.ok(["127.0.0.1", "localhost"].includes(url.hostname) && /^\/smartschools_lifecycle_\d+$/.test(url.pathname), "Use a disposable local lifecycle database.");
const output = execFileSync("supabase", ["status", "-o", "env"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const local = Object.fromEntries(output.split(/\r?\n/).map((line) => line.match(/^([A-Z0-9_]+)=(.*)$/)).filter(Boolean).map(([, k, v]) => [k, v.replace(/^"|"$/g, "")]));
for (const key of ["API_URL", "MAILPIT_URL"]) assert.equal(new URL(local[key]).hostname, "127.0.0.1");
const config = { get: (key) => ({ SUPABASE_URL: local.API_URL, SUPABASE_SERVICE_ROLE_KEY: local.SERVICE_ROLE_KEY })[key] };
const auth = new SupabaseAuthService(config);
const db = new PrismaClient({ datasources: { db: { url: url.toString() } } });
const emails = { dispatch: async () => ({ configured: false, sent: 0 }) };
const transfers = new SchoolTransfersService(db, emails);
const placements = new TeacherPlacementsService(db);
const discipline = new DisciplineCasesService(db);
const inbox = new FamilyInboxService(db);
const tag = randomUUID().slice(0, 8);
const users = [];
let org;
const auditIds = [];
async function account(label) {
  const email = `${label}-${tag}@example.test`;
  const user = await auth.createUserWithPassword(email, `Local-${randomUUID()}!`);
  users.push(user.id);
  return { id: user.id, email, emailConfirmedAt: new Date().toISOString() };
}
async function membership(schoolId, actor, role) {
  return db.schoolMembership.create({ data: { schoolId, authUserId: actor.id, email: actor.email, role, status: "ACTIVE",
    roleAssignments: { create: { role: { connect: { code: role } } } } } });
}
async function school(label) {
  const row = await db.school.create({ data: { organisationId: org.id, name: label, slug: `${label.toLowerCase()}-${tag}`,
    schoolCode: `SS-${randomUUID().slice(0, 8).toUpperCase()}`, location: "Abuja", schoolType: "Test", status: "ACTIVE" } });
  const campus = await db.campus.create({ data: { schoolId: row.id, name: "Main" } });
  const year = await db.academicYear.create({ data: { schoolId: row.id, name: "Test year", startsOn: new Date("2026-01-01"), endsOn: new Date("2035-12-31"), status: "ACTIVE" } });
  const grade = await db.grade.create({ data: { schoolId: row.id, name: "Grade 1" } });
  const arm = await db.classArm.create({ data: { schoolId: row.id, campusId: campus.id, academicYearId: year.id, gradeId: grade.id, name: "A" } });
  const term = await db.term.create({ data: { academicYearId: year.id, name: "Term 1", startsOn: new Date("2026-01-01"), endsOn: new Date("2035-12-31"), order: 1 } });
  const subject = await db.subject.create({ data: { schoolId: row.id, name: "Math" } });
  const offering = await db.subjectOffering.create({ data: { schoolId: row.id, classArmId: arm.id, subjectId: subject.id, termId: term.id } });
  return { ...row, arm, year, offering };
}
try {
  const admin = await account("admin");
  const guardian = await account("guardian");
  const teacher = await account("teacher");
  org = await db.organisation.create({ data: { name: `Lifecycle ${tag}`, slug: `lifecycle-${tag}` } });
  await db.organisationMembership.create({ data: { organisationId: org.id, authUserId: admin.id, email: admin.email,
    role: "ORGANISATION_ADMIN", status: "ACTIVE", roleAssignments: { create: { role: { connect: { code: "ORGANISATION_ADMIN" } } } } } });
  const a = await school("Source"), b = await school("Destination");
  await membership(a.id, admin, "SCHOOL_ADMIN"); await membership(b.id, admin, "SCHOOL_ADMIN");
  const parent = await membership(a.id, guardian, "PARENT");
  const teacherMember = await membership(a.id, teacher, "TEACHER");
  const student = await db.student.create({ data: { schoolId: a.id, firstName: "Ada", lastName: "Test",
    enrollments: { create: { schoolId: a.id, classArmId: a.arm.id, academicYearId: a.year.id } } } });
  await db.guardianRelationship.create({ data: { schoolId: a.id, studentId: student.id, guardianMembershipId: parent.id,
    relationship: "Parent", status: "ACTIVE", permissions: { communication: true, academic: true } } });

  const now = new Date();
  const suspension = await discipline.create(a.slug, admin, { studentId: student.id, kind: "SUSPENSION", category: "Conduct",
    incidentAt: new Date(+now - 60000).toISOString(), startsAt: now.toISOString(), endsAt: new Date(+now + 3600000).toISOString(),
    reason: "Local test decision", notice: "Please contact the school office." });
  assert.equal(await db.studentEnrollment.count({ where: { studentId: student.id, status: "ACTIVE" } }), 1);
  const appeal = await discipline.appeal(suspension.id, guardian, "Please reconsider this decision.");
  await discipline.review(a.slug, admin, suspension.id, { outcome: "OVERTURNED", notes: "Review completed locally.", notice: "The decision has been overturned.", appealId: appeal.id });
  const messages = await inbox.list(guardian);
  const message = messages.messages.find((m) => m.kind === "DISCIPLINE");
  assert.ok(message);
  await inbox.respond(guardian, message.id, "acknowledge");
  assert.ok((await inbox.list(guardian)).messages.find((m) => m.id === message.id).receipt.acknowledgedAt);
  const expiring = await discipline.create(a.slug, admin, { studentId: student.id, kind: "SUSPENSION", category: "Attendance",
    incidentAt: new Date(+now - 60000).toISOString(), startsAt: now.toISOString(), endsAt: new Date(+now + 3600000).toISOString(),
    reason: "Scheduled local test", notice: "Suspension schedule for testing." });
  await db.studentDiscipline.update({ where: { id: expiring.id }, data: { endsAt: new Date(Date.now() - 1000) } });
  assert.equal((await discipline.expire()).processed, 1);
  assert.equal((await discipline.expire()).processed, 0);
  assert.ok((await db.studentDiscipline.findUnique({ where: { id: expiring.id } })).reinstatedAt);
  console.log("PASS discipline, appeal, family inbox, acknowledgement and scheduled suspension expiry");

  const placement = await placements.create(org.slug, admin, { teacherId: teacherMember.id, offeringId: b.offering.id,
    kind: "SHARED", startsAt: new Date(new Date().toISOString().slice(0, 10)).toISOString(), reason: "Shared mathematics teaching" });
  assert.equal(await db.teacherAssignment.count({ where: { placementId: placement.id } }), 0);
  await placements.review(b.slug, admin, placement.id, true, "Approved for mathematics.");
  assert.equal(await db.teacherAssignment.count({ where: { placementId: placement.id, status: "ACTIVE" } }), 1);
  await placements.cancel(org.slug, admin, placement.id);
  assert.equal(await db.teacherAssignment.count({ where: { placementId: placement.id, status: "ENDED" } }), 1);
  console.log("PASS shared placement approval and cancellation");

  const tomorrow = new Date(); tomorrow.setUTCDate(tomorrow.getUTCDate() + 1); tomorrow.setUTCHours(0, 0, 0, 0);
  const transfer = await transfers.create(org.slug, admin, { kind: "STUDENT", sourceSchoolId: a.id, targetSchoolId: b.id,
    sourceStudentId: student.id, targetClassArmId: b.arm.id, effectiveAt: tomorrow.toISOString(),
    sourceAgreementAccepted: true, agreementTerms: "Retain academic history and carry guardian links.", reason: "Family requested transfer" });
  assert.ok(transfer.guardianNotifiedAt);
  const proposal = (await inbox.list(guardian)).messages.find((m) => m.kind === "SCHOOL_TRANSFER_PROPOSED");
  assert.ok(proposal);
  const appealed = await inbox.respond(guardian, proposal.id, "appeal", "Please clarify the proposed transfer.");
  await inbox.review(a.slug, admin, appealed.id, "Please contact the school office.");
  assert.equal((await inbox.list(guardian)).messages.find((m) => m.id === proposal.id).receipt.appealResponse, "Please contact the school office.");
  console.log("PASS family message appeal and school response");
  const approved = await transfers.review(b.slug, admin, transfer.id, true, "Agreement accepted.", true, b.arm.id);
  assert.equal(approved.scheduled, true);
  assert.equal((await transfers.executeDue()).completed, 0);
  const due = new Date(); due.setUTCHours(0, 0, 0, 0);
  await db.schoolTransfer.update({ where: { id: transfer.id }, data: { effectiveAt: due } });
  assert.equal((await transfers.executeDue()).completed, 1);
  const completed = await db.schoolTransfer.findUnique({ where: { id: transfer.id } });
  assert.ok(completed.executedAt);
  assert.equal(await db.studentEnrollment.count({ where: { studentId: completed.destinationPersonId, status: "ACTIVE" } }), 1);
  assert.equal(await db.guardianRelationship.count({ where: { studentId: completed.destinationPersonId, status: "ACTIVE" } }), 1);
  console.log("PASS scheduled transfer, receiving approval, execution and guardian continuation");

  const inviteEmail = `invite-${tag}@example.test`;
  const invited = await auth.inviteUserByEmail(inviteEmail, "http://localhost:3001/");
  users.push(invited.id);
  let delivered = false;
  for (let i = 0; i < 40 && !delivered; i++) {
    const response = await fetch(`${local.MAILPIT_URL}/api/v1/messages?limit=100`);
    assert.ok(response.ok);
    const data = await response.json();
    delivered = data.messages?.some((m) => JSON.stringify(m.To ?? m.to ?? []).toLowerCase().includes(inviteEmail)) ?? false;
    if (!delivered) await new Promise((resolve) => setTimeout(resolve, 250));
  }
  assert.ok(delivered, "Supabase invitation did not arrive in local Mailpit.");
  console.log("PASS real Supabase Auth invitation delivered to local Mailpit");
  const queued = await db.notificationEmail.count({ where: { recipient: guardian.email } });
  assert.ok(queued > 0);
  console.log(`PASS ${queued} family notification emails queued; external provider delivery not configured`);
} finally {
  if (org) {
    const schools = await db.school.findMany({ where: { organisationId: org.id }, select: { id: true } });
    const ids = schools.map((s) => s.id);
    await db.notificationEmail.deleteMany({ where: { recipient: { in: users.length ? [`guardian-${tag}@example.test`, `teacher-${tag}@example.test`] : [] } } });
    await db.auditEvent.deleteMany({ where: { actorAuthId: { in: users } } });
    await db.schoolTransfer.deleteMany({ where: { organisationId: org.id } });
    await db.school.deleteMany({ where: { id: { in: ids } } });
    await db.organisation.delete({ where: { id: org.id } });
  }
  for (const id of users) await auth.deleteUser(id).catch(() => undefined);
  await db.$disconnect();
}
