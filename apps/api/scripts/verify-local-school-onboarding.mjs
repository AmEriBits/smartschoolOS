import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  EnrollmentStatus,
  PrismaClient,
  SchoolApplicationStatus,
  SchoolMembershipRole,
  SchoolMembershipStatus,
  TeacherAssignmentStatus,
} from "@prisma/client";
import { createClient } from "@supabase/supabase-js";
import { SupabaseAuthService } from "../dist/auth/supabase-auth.service.js";
import { SchoolApplicationService } from "../dist/modules/schools/school-application.service.js";
import { SchoolPeopleService } from "../dist/modules/school-setup/school-people.service.js";
import { ParentWorkspaceService } from "../dist/modules/school-setup/parent-workspace.service.js";
import { SchoolSetupService } from "../dist/modules/school-setup/school-setup.service.js";
import { TeacherWorkspaceService } from "../dist/modules/school-setup/teacher-workspace.service.js";
import { InvitationExpiryService } from "../dist/modules/school-setup/invitation-expiry.service.js";

const databaseUrl = process.env.DATABASE_URL;
assert.ok(databaseUrl, "Set DATABASE_URL to the disposable local invitation test database.");
const database = new URL(databaseUrl);
assert.ok(["localhost", "127.0.0.1", "::1"].includes(database.hostname), "Refusing to write outside localhost.");
assert.equal(database.pathname, "/smartschools_invitation_test", "Refusing to write outside the disposable invitation test database.");

const statusOutput = execFileSync("supabase", ["status", "-o", "env"], { encoding: "utf8" });
const local = Object.fromEntries(
  statusOutput
    .split(/\r?\n/)
    .map((line) => line.match(/^([A-Z0-9_]+)=(.*)$/))
    .filter(Boolean)
    .map(([, key, rawValue]) => [key, rawValue.replace(/^"|"$/g, "")]),
);
assert.equal(new URL(local.API_URL).hostname, "127.0.0.1", "Refusing to use a non-local Auth provider.");

const applicantEmail = `applicant-${randomUUID()}@example.test`;
const administratorEmail = `administrator-${randomUUID()}@example.test`;
const schoolSlug = `onboarding-${randomUUID().slice(0, 8)}`;
const config = {
  get(name) {
    return {
      SUPABASE_URL: local.API_URL,
      SUPABASE_PUBLISHABLE_KEY: local.PUBLISHABLE_KEY,
      SUPABASE_SERVICE_ROLE_KEY: local.SERVICE_ROLE_KEY,
      SCHOOL_PORTAL_ORIGIN: "http://localhost:3001",
      WEB_ORIGIN: "http://localhost:3001",
    }[name];
  },
};
const auth = new SupabaseAuthService(config);
const browserAuth = createClient(local.API_URL, local.PUBLISHABLE_KEY, {
  auth: { autoRefreshToken: false, detectSessionInUrl: false, persistSession: false },
});
const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
const applications = new SchoolApplicationService(prisma, auth, config);
const schoolPeople = new SchoolPeopleService(prisma, auth, config);
const schoolSetup = new SchoolSetupService(prisma);
const teacherWorkspace = new TeacherWorkspaceService(prisma);
const parentWorkspace = new ParentWorkspaceService(prisma);
const invitationExpiry = new InvitationExpiryService(prisma);
const authUserIds = [];
const applicationIds = [];
const additionalSchoolIds = [];
const externalSchoolIds = [];
const externalOrganisationIds = [];
const campusIds = [];
const grantIds = [];
const auditEntityIds = [];
let organisationId;
let schoolId;

async function seedAcademicClass(school, campusId, academicYear, className) {
  const year = await prisma.academicYear.upsert({
    where: { schoolId_name: { schoolId: school.id, name: academicYear } },
    create: {
      schoolId: school.id,
      name: academicYear,
      startsOn: new Date("2026-08-01T00:00:00.000Z"),
      endsOn: new Date("2027-07-31T00:00:00.000Z"),
      status: "ACTIVE",
    },
    update: {},
    select: { id: true },
  });
  const grade = await prisma.grade.upsert({
    where: { schoolId_name: { schoolId: school.id, name: "Test Grade" } },
    create: { schoolId: school.id, name: "Test Grade" },
    update: {},
    select: { id: true },
  });
  return prisma.classArm.create({
    data: {
      schoolId: school.id,
      campusId,
      academicYearId: year.id,
      gradeId: grade.id,
      name: className,
    },
    select: { id: true, academicYearId: true },
  });
}

async function waitForEmail(recipient) {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const response = await fetch(`${local.MAILPIT_URL}/api/v1/messages?limit=100`);
    assert.equal(response.ok, true, `Mailpit returned HTTP ${response.status}.`);
    const inbox = await response.json();
    const stub = inbox.messages?.find((message) =>
      JSON.stringify(message.To ?? message.to ?? []).toLowerCase().includes(recipient.toLowerCase()),
    );
    if (stub) {
      const detail = await fetch(`${local.MAILPIT_URL}/api/v1/message/${encodeURIComponent(stub.ID ?? stub.id)}`);
      assert.equal(detail.ok, true);
      return detail.json();
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`No local Auth email arrived for ${recipient}.`);
}

async function verifyEmailFromMessage(message) {
  const body = `${message.Text ?? ""}\n${message.HTML ?? ""}`;
  const rawLink = body.match(/https?:\/\/[^\s"'<>]+\/auth\/v1\/verify[^\s"'<>]*/i)?.[0];
  assert.ok(rawLink, "Auth email did not contain a local verification link.");
  const verifyUrl = new URL(rawLink.replaceAll("&amp;", "&"));
  assert.equal(new URL(verifyUrl).hostname, "127.0.0.1");
  const response = await fetch(verifyUrl, { redirect: "manual" });
  assert.ok(response.status >= 300 && response.status < 400, `Auth link returned HTTP ${response.status}.`);
  const location = response.headers.get("location");
  assert.ok(location, "Auth verification did not redirect to the school application.");
  const callback = new URL(location, "http://localhost:3001");
  const tokenParams = new URLSearchParams(callback.hash.slice(1));
  const accessToken = tokenParams.get("access_token");
  const refreshToken = tokenParams.get("refresh_token");
  assert.ok(accessToken && refreshToken, "Auth callback did not contain a usable verified session.");
  const { data, error } = await browserAuth.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
  assert.ifError(error);
  assert.ok(data.session);
  return data.session;
}

try {
  const { data: signup, error: signupError } = await browserAuth.auth.signUp({
    email: applicantEmail,
    password: `Local-test-${randomUUID()}!`,
    options: { emailRedirectTo: "http://localhost:3001/schools/new" },
  });
  assert.ifError(signupError);
  assert.ok(signup.user);
  authUserIds.push(signup.user.id);
  assert.equal(signup.session, null, "Signup must wait for email verification before issuing a session.");
  const applicantSession = await verifyEmailFromMessage(await waitForEmail(applicantEmail));
  const verifiedApplicant = await auth.verifyAccessToken(applicantSession.access_token);
  assert.equal(verifiedApplicant.id, signup.user.id);
  assert.equal(verifiedApplicant.email, applicantEmail);
  assert.ok(verifiedApplicant.emailConfirmedAt);
  console.log("PASS applicant signs up and verifies email through the local Auth email link");

  const submitted = await applications.submitApplication(verifiedApplicant, {
    organisationName: `Onboarding Organisation ${schoolSlug}`,
    schoolName: `Onboarding School ${schoolSlug}`,
    firstCampusName: "Main Campus",
    schoolAddress: "12 Test Avenue, Central Area",
    location: "Abuja",
    schoolType: "Secondary school",
    ownershipType: "Private",
    contactName: "Local Test Applicant",
    contactPhone: "+234 800 000 0000",
    administratorEmail,
  });
  assert.equal(submitted.status, SchoolApplicationStatus.PENDING_REVIEW);
  applicationIds.push(submitted.id);
  assert.equal(await prisma.school.count({ where: { application: { id: submitted.id } } }), 0);
  const reviewRecord = await applications.getPlatformApplication(submitted.id);
  assert.equal(reviewRecord.schoolAddress, "12 Test Avenue, Central Area");
  assert.equal(reviewRecord.ownershipType, "Private");
  assert.equal(reviewRecord.contactPhone, "+234 800 000 0000");
  assert.equal((await applications.getLatestApplication(verifiedApplicant.id))?.id, submitted.id);
  console.log("PASS verified representative submits an application; review details are stored and no school exists yet");

  const approved = await applications.approveApplication(submitted.id, verifiedApplicant);
  schoolId = approved.id;
  const application = await prisma.schoolApplication.findUnique({
    where: { id: submitted.id },
    select: { status: true, organisationId: true, schoolId: true },
  });
  assert.equal(application.status, SchoolApplicationStatus.APPROVED);
  assert.equal(application.schoolId, approved.id);
  organisationId = application.organisationId;
  assert.ok(organisationId);
  const school = await prisma.school.findUnique({
    where: { id: schoolId },
    include: {
      organisation: { select: { name: true, slug: true } },
      campuses: true,
      memberships: { where: { role: SchoolMembershipRole.SCHOOL_ADMIN } },
    },
  });
  assert.equal(school.status, "ONBOARDING");
  assert.equal(school.discoverable, false);
  assert.equal(school.address, "12 Test Avenue, Central Area");
  assert.equal(school.ownershipType, "Private");
  assert.equal(school.campuses.length, 1);
  assert.equal(school.campuses[0].isMainSite, true);
  assert.equal(school.memberships[0].status, SchoolMembershipStatus.INVITED);
  assert.match(school.schoolCode, /^SS-[A-F0-9]{8}$/);
  assert.equal(approved.invitationStatus, "INVITED");
  await assert.rejects(
    () => applications.approveApplication(submitted.id, verifiedApplicant),
    (error) => error?.getStatus?.() === 409,
  );
  assert.equal(await prisma.organisation.count({ where: { id: organisationId } }), 1);
  assert.equal(await prisma.school.count({ where: { id: schoolId } }), 1);
  console.log("PASS approval provisions one organisation, school, main campus, school code, and administrator invitation");

  const inboxResponse = await fetch(`${local.MAILPIT_URL}/api/v1/messages?limit=100`);
  assert.equal(inboxResponse.ok, true);
  const inbox = await inboxResponse.json();
  const messageStub = inbox.messages?.find((message) =>
    JSON.stringify(message.To ?? message.to ?? []).toLowerCase().includes(administratorEmail.toLowerCase()),
  );
  assert.ok(messageStub, "Administrator invitation did not arrive in local Mailpit.");
  const messageResponse = await fetch(`${local.MAILPIT_URL}/api/v1/message/${encodeURIComponent(messageStub.ID ?? messageStub.id)}`);
  assert.equal(messageResponse.ok, true);
  const message = await messageResponse.json();
  const messageText = `${message.Subject ?? ""}\n${message.Text ?? ""}\n${message.HTML ?? ""}`;
  assert.ok(messageText.includes(`http://localhost:3001/s/${school.slug}/workspace/school-admin`));
  console.log("PASS the administrator email contains the provisioned school's private workspace link");

  const administratorSession = await verifyEmailFromMessage(message);
  const verifiedAdministrator = await auth.verifyAccessToken(administratorSession.access_token);
  assert.equal(verifiedAdministrator.id, school.memberships[0].authUserId);
  assert.equal(verifiedAdministrator.email, administratorEmail);
  assert.ok(verifiedAdministrator.emailConfirmedAt);
  authUserIds.push(verifiedAdministrator.id);
  const accepted = await applications.acceptInvitation(school.slug, "school-admin", verifiedAdministrator);
  assert.equal(accepted.newlyAccepted, true);
  assert.equal(accepted.activationRequired, true);
  const activeMembership = await prisma.schoolMembership.findFirst({
    where: { schoolId, role: SchoolMembershipRole.SCHOOL_ADMIN },
  });
  authUserIds.push(activeMembership.authUserId);
  assert.equal(activeMembership.status, SchoolMembershipStatus.ACTIVE);
  console.log("PASS invited school administrator accepts and gets an active membership");

  const privatePortal = await applications.getSchoolPortal(school.slug);
  assert.equal(privatePortal?.discoverable, false);
  assert.equal(
    (await applications.listDiscoverableSchools(school.schoolCode)).some((entry) => entry.id === schoolId),
    false,
  );
  const activated = await applications.activateSchool(schoolId, verifiedApplicant, true);
  assert.equal(activated.id, schoolId);
  assert.equal((await applications.getSchoolPortal(school.slug))?.id, schoolId);
  assert.equal((await applications.getSchoolPortal(school.slug))?.discoverable, true);
  const publicSchool = await applications.listDiscoverableSchools(school.schoolCode);
  assert.equal(publicSchool.some((entry) => entry.id === schoolId), true);
  console.log("PASS activation opts into public discovery; the private portal remains available by direct link");

  const schoolSetupData = await schoolSetup.getSetup(school.slug, verifiedAdministrator);
  assert.equal(schoolSetupData.school.organisation.slug, school.organisation.slug);
  assert.equal(schoolSetupData.school.organisation.name, school.organisation.name);
  const addedCampus = await schoolSetup.createCampus(school.slug, verifiedAdministrator, {
    name: "North Campus",
    address: "14 Test Avenue, Central Area",
  });
  campusIds.push(addedCampus.id);
  const organisationWorkspace = await applications.listOrganisationSchools(school.organisation.slug, verifiedAdministrator);
  assert.equal(organisationWorkspace.organisation.name, school.organisation.name);
  assert.equal(organisationWorkspace.schools.length, 1);
  assert.deepEqual(
    organisationWorkspace.schools[0].campuses.map(({ name }) => name).sort(),
    ["Main Campus", "North Campus"],
  );
  assert.deepEqual(
    organisationWorkspace.schools[0].memberships.map(({ email }) => email),
    [administratorEmail],
  );
  console.log("PASS school administrator can view their organisation and its campus summary without organisation-wide admin access");

  const additionalApplication = await applications.submitOrganisationSchoolApplication(school.organisation.slug, verifiedApplicant, {
    schoolName: `Additional School ${schoolSlug}`,
    firstCampusName: "West Campus",
    schoolAddress: "21 Test Avenue, Central Area",
    location: "Abuja",
    schoolType: "Primary school",
    ownershipType: "Private",
    contactName: "Local Test Applicant",
    contactPhone: "+234 800 000 0002",
    administratorEmail: applicantEmail,
  });
  applicationIds.push(additionalApplication.id);
  assert.equal(additionalApplication.status, SchoolApplicationStatus.PENDING_REVIEW);
  const workspaceWithPending = await applications.listOrganisationSchools(school.organisation.slug, verifiedApplicant);
  assert.equal(workspaceWithPending.pendingApplications[0].id, additionalApplication.id);
  const additionalSchool = await applications.approveApplication(additionalApplication.id, verifiedApplicant);
  additionalSchoolIds.push(additionalSchool.id);
  const additionalRecord = await prisma.schoolApplication.findUnique({
    where: { id: additionalApplication.id },
    select: { organisationId: true, schoolId: true },
  });
  assert.equal(additionalRecord.organisationId, organisationId);
  assert.equal(additionalRecord.schoolId, additionalSchool.id);
  assert.equal(await prisma.organisation.count({ where: { id: organisationId } }), 1);
  const workspaceAfterApproval = await applications.listOrganisationSchools(school.organisation.slug, verifiedAdministrator);
  assert.equal(workspaceAfterApproval.schools.length, 2);
  assert.equal(workspaceAfterApproval.schools.find(({ id }) => id === schoolId).memberships.length, 1);
  assert.equal(workspaceAfterApproval.schools.find(({ id }) => id === additionalSchool.id).memberships.length, 0);
  console.log("PASS organisation can submit another school for platform review and approval provisions it under the existing organisation");

  await applications.activateSchool(additionalSchool.id, verifiedApplicant, true);
  const additionalCampus = await prisma.campus.findFirst({
    where: { schoolId: additionalSchool.id },
    select: { id: true },
  });
  assert.ok(additionalCampus);
  const accessClass = await seedAcademicClass(additionalSchool, additionalCampus.id, "2026-27", "Access Class");
  const unselectedClass = await seedAcademicClass(additionalSchool, additionalCampus.id, "2026-27", "Unselected Class");
  const accessStudent = await prisma.student.create({
    data: {
      schoolId: additionalSchool.id,
      firstName: "Roster",
      lastName: "Student",
      studentNumber: `STU-${randomUUID().slice(0, 8)}`,
      enrollments: {
        create: {
          schoolId: additionalSchool.id,
          classArmId: accessClass.id,
          academicYearId: accessClass.academicYearId,
        },
      },
    },
    select: { id: true },
  });
  auditEntityIds.push(accessStudent.id);
  const teacherEmail = `teacher-${randomUUID()}@example.test`;
  const teacherPassword = `Local-test-${randomUUID()}!`;
  const teacherAuthUser = await auth.createUserWithPassword(teacherEmail, teacherPassword);
  authUserIds.push(teacherAuthUser.id);
  const teacherProfile = await prisma.profile.create({
    data: { authUserId: teacherAuthUser.id, email: teacherEmail },
  });
  const teacherSignIn = await browserAuth.auth.signInWithPassword({ email: teacherEmail, password: teacherPassword });
  assert.ifError(teacherSignIn.error);
  assert.ok(teacherSignIn.data.session);
  const verifiedTeacher = await auth.verifyAccessToken(teacherSignIn.data.session.access_token);
  const teacherInvite = await schoolPeople.inviteTeacher(school.slug, verifiedAdministrator, { email: teacherEmail });
  assert.equal(teacherInvite.status, SchoolMembershipStatus.INVITE_PENDING);
  assert.equal(teacherInvite.requiresSignIn, true);
  const teacherMembership = await prisma.schoolMembership.findFirst({
    where: { schoolId, email: teacherEmail, role: SchoolMembershipRole.TEACHER },
    select: { id: true },
  });
  assert.ok(teacherMembership);
  const homeAccepted = await applications.acceptInvitation(school.slug, "teacher", verifiedTeacher);
  assert.equal(homeAccepted.accessMode, "HOME");
  assert.equal(homeAccepted.newlyAccepted, false);
  const homeClassA = await seedAcademicClass(school, school.campuses[0].id, "2026-27", "Transfer Source");
  const homeClassB = await seedAcademicClass(school, school.campuses[0].id, "2026-27", "Transfer Destination");
  const nextYearClass = await seedAcademicClass(school, school.campuses[0].id, "2027-28", "Next Year");
  const transferStudent = await prisma.student.create({
    data: {
      schoolId: school.id,
      firstName: "Transfer",
      lastName: "Student",
      studentProfile: { create: {} },
      enrollments: {
        create: {
          schoolId: school.id,
          classArmId: homeClassA.id,
          academicYearId: homeClassA.academicYearId,
        },
      },
    },
    select: { id: true },
  });
  const previousPlacement = await prisma.studentEnrollment.findFirstOrThrow({
    where: { studentId: transferStudent.id, status: EnrollmentStatus.ACTIVE },
    select: { id: true },
  });
  const transfer = await schoolPeople.transferStudent(school.slug, verifiedAdministrator, transferStudent.id, {
    classArmId: homeClassB.id,
    reason: "Mid-year campus and class move",
  });
  auditEntityIds.push(transferStudent.id, transfer.previousEnrollmentId, transfer.enrollment.id);
  assert.equal(transfer.previousEnrollmentId, previousPlacement.id);
  assert.equal(
    (await prisma.studentEnrollment.findUnique({ where: { id: previousPlacement.id } })).status,
    EnrollmentStatus.ENDED,
  );
  assert.equal(
    await prisma.studentEnrollment.count({
      where: { studentId: transferStudent.id, academicYearId: homeClassA.academicYearId, status: EnrollmentStatus.ACTIVE },
    }),
    1,
  );
  await assert.rejects(
    () => schoolPeople.transferStudent(school.slug, verifiedAdministrator, transferStudent.id, {
      classArmId: nextYearClass.id,
      reason: "Must not transfer across academic years",
    }),
    (error) => error?.getStatus?.() === 409,
  );
  const history = await prisma.studentEnrollment.findMany({
    where: { studentId: transferStudent.id },
    orderBy: { startsAt: "asc" },
    select: { status: true, transferReason: true, endsAt: true },
  });
  assert.deepEqual(history.map(({ status }) => status), [EnrollmentStatus.ENDED, EnrollmentStatus.ACTIVE]);
  assert.equal(history[0].transferReason, "Mid-year campus and class move");
  assert.ok(history[0].endsAt);

  const homeSubject = await prisma.subject.create({
    data: { schoolId: school.id, name: `Transfer Subject ${randomUUID()}` },
    select: { id: true },
  });
  const homeTerm = await prisma.term.create({
    data: {
      academicYearId: homeClassA.academicYearId,
      name: "Term 1",
      startsOn: new Date("2026-08-01T00:00:00.000Z"),
      endsOn: new Date("2026-12-31T00:00:00.000Z"),
      order: 1,
    },
    select: { id: true },
  });
  const homeOffering = await prisma.subjectOffering.create({
    data: {
      schoolId: school.id,
      classArmId: homeClassB.id,
      subjectId: homeSubject.id,
      termId: homeTerm.id,
    },
    select: { id: true },
  });
  const teacherAssignment = await schoolPeople.assignTeacher(school.slug, verifiedAdministrator, {
    teacherMembershipId: teacherMembership.id,
    subjectOfferingId: homeOffering.id,
  });
  await schoolPeople.unassignTeacher(school.slug, verifiedAdministrator, teacherAssignment.id);
  auditEntityIds.push(teacherAssignment.id);
  assert.equal(
    (await prisma.teacherAssignment.findUnique({ where: { id: teacherAssignment.id } })).status,
    TeacherAssignmentStatus.ENDED,
  );
  console.log("PASS mid-year student and teacher placement changes retain ended history and enforce one current placement");

  await assert.rejects(
    () => prisma.schoolMembership.create({
      data: {
        schoolId: additionalSchool.id,
        authUserId: teacherAuthUser.id,
        profileId: teacherProfile.id,
        email: teacherEmail,
        role: SchoolMembershipRole.TEACHER,
        status: SchoolMembershipStatus.INVITE_PENDING,
        roleAssignments: { create: { role: { connect: { code: "TEACHER" } } } },
        teacherProfile: { create: { schoolId: additionalSchool.id } },
      },
    }),
    (error) => error?.code === "P2002",
  );
  console.log("PASS an existing verified account accepts one active home-school teacher membership");

  await assert.rejects(
    () => schoolPeople.inviteTeacher(additionalSchool.slug, verifiedApplicant, { email: teacherEmail }),
    (error) => error?.getStatus?.() === 409,
  );
  await assert.rejects(
    () => teacherWorkspace.getWorkspace(additionalSchool.slug, verifiedTeacher),
    (error) => error?.getStatus?.() === 403,
  );
  console.log("PASS a teacher cannot be invited into a second active home school");

  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
  const grant = await applications.createTeacherSchoolAccessGrant(school.organisation.slug, verifiedApplicant, {
    teacherMembershipId: teacherMembership.id,
    targetSchoolId: additionalSchool.id,
    campusIds: [additionalCampus.id],
    classArmIds: [accessClass.id],
    includeClassRosters: true,
    expiresAt,
    reason: "Temporary leadership support across campuses",
  });
  grantIds.push(grant.id);
  const externalOrganisation = await prisma.organisation.create({
    data: {
      name: `External Organisation ${randomUUID()}`,
      slug: `external-${randomUUID().slice(0, 12)}`,
    },
    select: { id: true },
  });
  externalOrganisationIds.push(externalOrganisation.id);
  const externalSchool = await prisma.school.create({
    data: {
      organisationId: externalOrganisation.id,
      name: `External School ${randomUUID()}`,
      slug: `external-school-${randomUUID().slice(0, 12)}`,
      schoolCode: `SS-${randomUUID().replaceAll("-", "").slice(0, 8).toUpperCase()}`,
      location: "Abuja",
      schoolType: "Primary school",
      status: "ACTIVE",
    },
    select: { id: true },
  });
  externalSchoolIds.push(externalSchool.id);
  await assert.rejects(
    () => applications.createTeacherSchoolAccessGrant(school.organisation.slug, verifiedApplicant, {
      teacherMembershipId: teacherMembership.id,
      targetSchoolId: externalSchool.id,
      campusIds: [additionalCampus.id],
      classArmIds: [accessClass.id],
      expiresAt,
      reason: "Cross-organisation grant must be rejected",
    }),
    (error) => error?.getStatus?.() === 404,
  );
  await assert.rejects(
    () => applications.createTeacherSchoolAccessGrant(school.organisation.slug, verifiedAdministrator, {
      teacherMembershipId: teacherMembership.id,
      targetSchoolId: additionalSchool.id,
      campusIds: [additionalCampus.id],
      classArmIds: [accessClass.id],
      expiresAt,
      reason: "School administrators cannot grant this access",
    }),
    (error) => error?.getStatus?.() === 403,
  );
  await assert.rejects(
    () => applications.createTeacherSchoolAccessGrant(school.organisation.slug, verifiedApplicant, {
      teacherMembershipId: teacherMembership.id,
      targetSchoolId: additionalSchool.id,
      campusIds: [school.campuses[0].id],
      classArmIds: [accessClass.id],
      expiresAt,
      reason: "Invalid campus boundary check",
    }),
    (error) => error?.getStatus?.() === 400,
  );
  const grantedAccess = await applications.acceptInvitation(additionalSchool.slug, "teacher", verifiedTeacher);
  assert.equal(grantedAccess.accessMode, "READ_ONLY");
  assert.deepEqual(grantedAccess.readOnlyAccess.campuses.map(({ id }) => id), [additionalCampus.id]);
  const readOnlyWorkspace = await teacherWorkspace.getWorkspace(additionalSchool.slug, verifiedTeacher);
  assert.equal(readOnlyWorkspace.accessMode, "READ_ONLY");
  assert.equal(readOnlyWorkspace.assignments.length, 0);
  assert.deepEqual(readOnlyWorkspace.readOnlyAccess.campuses.map(({ id }) => id), [additionalCampus.id]);
  assert.equal(readOnlyWorkspace.readOnlyAccess.classes.length, 1);
  assert.equal(readOnlyWorkspace.readOnlyAccess.classes[0].id, accessClass.id);
  assert.deepEqual(
    readOnlyWorkspace.readOnlyAccess.classes[0].students.map(({ id }) => id),
    [accessStudent.id],
  );
  assert.equal(readOnlyWorkspace.readOnlyAccess.classes.some(({ id }) => id === unselectedClass.id), false);

  const guardianEmail = `guardian-${randomUUID()}@example.test`;
  const guardianPassword = `Local-test-${randomUUID()}!`;
  const guardianAuth = await auth.createUserWithPassword(guardianEmail, guardianPassword);
  authUserIds.push(guardianAuth.id);
  const guardianProfile = await prisma.profile.create({
    data: { authUserId: guardianAuth.id, email: guardianEmail },
    select: { id: true },
  });
  const guardianSignIn = await browserAuth.auth.signInWithPassword({
    email: guardianEmail,
    password: guardianPassword,
  });
  assert.ifError(guardianSignIn.error);
  const verifiedGuardian = await auth.verifyAccessToken(guardianSignIn.data.session.access_token);
  const academicGuardianPermissions = {
    academic: true,
    attendance: false,
    finance: false,
    communication: true,
    consent: false,
    emergencyContact: false,
    pickup: false,
  };
  const firstGuardianLink = await schoolPeople.inviteGuardian(school.slug, verifiedAdministrator, {
    email: guardianEmail,
    studentId: transferStudent.id,
    relationship: "Guardian",
    permissions: academicGuardianPermissions,
  });
  assert.equal(firstGuardianLink.requiresSignIn, true);
  await applications.acceptInvitation(school.slug, "parent", verifiedGuardian);
  const sibling = await prisma.student.create({
    data: {
      schoolId: school.id,
      firstName: "Sibling",
      lastName: "Student",
      enrollments: {
        create: {
          schoolId: school.id,
          classArmId: homeClassB.id,
          academicYearId: homeClassB.academicYearId,
        },
      },
    },
    select: { id: true },
  });
  auditEntityIds.push(sibling.id);
  const siblingLink = await schoolPeople.inviteGuardian(school.slug, verifiedAdministrator, {
    email: guardianEmail,
    studentId: sibling.id,
    relationship: "Parent",
    permissions: { ...academicGuardianPermissions, academic: false },
  });
  assert.equal(siblingLink.status, SchoolMembershipStatus.ACTIVE);
  const crossSchoolLink = await schoolPeople.inviteGuardian(additionalSchool.slug, verifiedApplicant, {
    email: guardianEmail,
    studentId: accessStudent.id,
    relationship: "Parent",
    permissions: academicGuardianPermissions,
  });
  assert.equal(crossSchoolLink.requiresSignIn, true);
  await applications.acceptInvitation(additionalSchool.slug, "parent", verifiedGuardian);
  const familyBeforeRevocation = await parentWorkspace.getFamilyWorkspace(verifiedGuardian);
  assert.equal(familyBeforeRevocation.children.length, 3);
  const siblingRecord = familyBeforeRevocation.children.find(({ relationshipId }) => relationshipId === siblingLink.relationshipId);
  assert.ok(siblingRecord);
  assert.equal(siblingRecord.student.studentNumber, undefined);
  assert.deepEqual(siblingRecord.student.enrollments, []);
  await schoolPeople.revokeGuardianRelationship(school.slug, verifiedAdministrator, firstGuardianLink.relationshipId, {});
  const familyAfterRevocation = await parentWorkspace.getFamilyWorkspace(verifiedGuardian);
  assert.equal(familyAfterRevocation.children.length, 2);
  assert.equal(
    familyAfterRevocation.children.some(({ relationshipId }) => relationshipId === firstGuardianLink.relationshipId),
    false,
  );
  assert.ok(familyAfterRevocation.children.some(({ school: childSchool }) => childSchool.id === additionalSchool.id));

  const secondGuardianEmail = `guardian-${randomUUID()}@example.test`;
  const secondGuardianPassword = `Local-test-${randomUUID()}!`;
  const secondGuardianAuth = await auth.createUserWithPassword(secondGuardianEmail, secondGuardianPassword);
  authUserIds.push(secondGuardianAuth.id);
  await prisma.profile.create({ data: { authUserId: secondGuardianAuth.id, email: secondGuardianEmail } });
  const secondGuardianSignIn = await browserAuth.auth.signInWithPassword({
    email: secondGuardianEmail,
    password: secondGuardianPassword,
  });
  assert.ifError(secondGuardianSignIn.error);
  const verifiedSecondGuardian = await auth.verifyAccessToken(secondGuardianSignIn.data.session.access_token);
  const secondGuardianLink = await schoolPeople.inviteGuardian(school.slug, verifiedAdministrator, {
    email: secondGuardianEmail,
    studentId: transferStudent.id,
    relationship: "Parent",
    permissions: academicGuardianPermissions,
  });
  await applications.acceptInvitation(school.slug, "parent", verifiedSecondGuardian);
  const sharedCustodyWorkspace = await parentWorkspace.getFamilyWorkspace(verifiedSecondGuardian);
  assert.equal(sharedCustodyWorkspace.children.length, 1);
  assert.equal(sharedCustodyWorkspace.children[0].relationshipId, secondGuardianLink.relationshipId);
  auditEntityIds.push(
    firstGuardianLink.relationshipId,
    siblingLink.relationshipId,
    crossSchoolLink.relationshipId,
    secondGuardianLink.relationshipId,
  );
  console.log("PASS family workspace aggregates explicitly accepted links across schools and revocation preserves sibling and shared-custody links");
  await assert.rejects(
    () => teacherWorkspace.createClasswork(additionalSchool.slug, randomUUID(), verifiedTeacher, {
      type: "LESSON",
      title: "Not permitted",
      content: "This operation must remain home-school-only.",
    }),
    (error) => error?.getStatus?.() === 403,
  );
  console.log("PASS campus-scoped grants expose only a read-only summary and deny teaching actions");

  await applications.revokeTeacherSchoolAccessGrant(school.organisation.slug, verifiedApplicant, grant.id);
  await assert.rejects(
    () => teacherWorkspace.getWorkspace(additionalSchool.slug, verifiedTeacher),
    (error) => error?.getStatus?.() === 403,
  );
  const renewedGrant = await applications.createTeacherSchoolAccessGrant(school.organisation.slug, verifiedApplicant, {
    teacherMembershipId: teacherMembership.id,
    targetSchoolId: additionalSchool.id,
    campusIds: [additionalCampus.id],
    classArmIds: [accessClass.id],
    expiresAt,
    reason: "Temporary leadership support across campuses",
  });
  grantIds.push(renewedGrant.id);
  const noRosterAccess = await teacherWorkspace.getWorkspace(additionalSchool.slug, verifiedTeacher);
  assert.equal(noRosterAccess.readOnlyAccess.includeClassRosters, false);
  assert.equal("students" in noRosterAccess.readOnlyAccess.classes[0], false);
  await prisma.teacherSchoolAccessGrant.update({
    where: { id: renewedGrant.id },
    data: { expiresAt: new Date(Date.now() - 1000) },
  });
  await assert.rejects(
    () => teacherWorkspace.getWorkspace(additionalSchool.slug, verifiedTeacher),
    (error) => error?.getStatus?.() === 403,
  );
  await invitationExpiry.runNow();
  const expiredGrant = await prisma.teacherSchoolAccessGrant.findUnique({ where: { id: renewedGrant.id } });
  assert.equal(expiredGrant.revocationReason, "EXPIRED");
  assert.ok(expiredGrant.revokedAt);
  console.log("PASS organisation administrators can revoke grants and expired grants no longer authorize access");

  const suspensionGrant = await applications.createTeacherSchoolAccessGrant(school.organisation.slug, verifiedApplicant, {
    teacherMembershipId: teacherMembership.id,
    targetSchoolId: additionalSchool.id,
    campusIds: [additionalCampus.id],
    classArmIds: [accessClass.id],
    expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    reason: "Temporary class cover before organisation access suspension",
  });
  grantIds.push(suspensionGrant.id);
  await prisma.organisationMembership.create({
    data: {
      organisationId,
      authUserId: teacherAuthUser.id,
      profileId: teacherProfile.id,
      email: teacherEmail,
      role: "ORGANISATION_ADMIN",
      status: "SUSPENDED",
    },
  });
  await assert.rejects(
    () => teacherWorkspace.getWorkspace(additionalSchool.slug, verifiedTeacher),
    (error) => error?.getStatus?.() === 403,
  );
  await invitationExpiry.runNow();
  const suspendedGrant = await prisma.teacherSchoolAccessGrant.findUnique({ where: { id: suspensionGrant.id } });
  assert.equal(suspendedGrant.revocationReason, "ORGANISATION_ACCESS_SUSPENDED");
  await assert.rejects(
    () => applications.createTeacherSchoolAccessGrant(school.organisation.slug, verifiedApplicant, {
      teacherMembershipId: teacherMembership.id,
      targetSchoolId: additionalSchool.id,
      campusIds: [additionalCampus.id],
      classArmIds: [accessClass.id],
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      reason: "Must not grant while organisation access is suspended",
    }),
    (error) => error?.getStatus?.() === 409,
  );
  console.log("PASS suspended organisation membership blocks and revokes temporary teacher grants");
  await prisma.organisationMembership.deleteMany({
    where: { organisationId, authUserId: teacherAuthUser.id },
  });

  const moveGrant = await applications.createTeacherSchoolAccessGrant(school.organisation.slug, verifiedApplicant, {
    teacherMembershipId: teacherMembership.id,
    targetSchoolId: additionalSchool.id,
    campusIds: [additionalCampus.id],
    classArmIds: [accessClass.id],
    expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    reason: "Temporary class cover before the school move",
  });
  grantIds.push(moveGrant.id);
  const renamedSchool = `Renamed ${additionalSchool.name}`;
  const identityUpdate = await applications.updatePlatformSchoolIdentity(additionalSchool.id, verifiedApplicant, {
    name: renamedSchool,
    organisationId: externalOrganisation.id,
    reason: "School is moving under the external organisation",
  });
  assert.equal(identityUpdate.id, additionalSchool.id);
  assert.equal(identityUpdate.slug, additionalSchool.slug);
  assert.equal(identityUpdate.revokedGrantCount, 1);
  const movedGrant = await prisma.teacherSchoolAccessGrant.findUnique({ where: { id: moveGrant.id } });
  assert.equal(movedGrant.revocationReason, "ORGANISATION_CHANGED");
  assert.ok(movedGrant.revokedAt);
  const identityHistory = await prisma.auditEvent.findFirst({
    where: { entityType: "school", entityId: additionalSchool.id, action: "school.identity.updated" },
    orderBy: { createdAt: "desc" },
  });
  assert.equal(identityHistory.details.oldOrganisation.id, organisationId);
  assert.equal(identityHistory.details.newOrganisation.id, externalOrganisation.id);
  assert.equal(identityHistory.details.slug, additionalSchool.slug);
  const familyAfterSchoolMove = await parentWorkspace.getFamilyWorkspace(verifiedGuardian);
  assert.equal(
    familyAfterSchoolMove.children.find(({ school: childSchool }) => childSchool.id === additionalSchool.id).school.name,
    renamedSchool,
  );
  await assert.rejects(
    () => teacherWorkspace.getWorkspace(additionalSchool.slug, verifiedTeacher),
    (error) => error?.getStatus?.() === 403,
  );
  console.log("PASS platform school moves preserve stable IDs and family links while revoking cross-organisation grants");

  await schoolPeople.endTeacherAccess(school.slug, verifiedAdministrator, teacherMembership.id);
  assert.equal(
    (await prisma.teacherSchoolAccessGrant.findUnique({ where: { id: renewedGrant.id } })).revokedAt !== null,
    true,
  );
  const transferInvite = await schoolPeople.inviteTeacher(additionalSchool.slug, verifiedApplicant, { email: teacherEmail });
  assert.equal(transferInvite.status, SchoolMembershipStatus.INVITE_PENDING);
  assert.equal(transferInvite.requiresSignIn, true);
  const transferred = await applications.acceptInvitation(additionalSchool.slug, "teacher", verifiedTeacher);
  assert.equal(transferred.accessMode, "HOME");
  assert.equal((await prisma.schoolMembership.findUnique({ where: { id: teacherMembership.id } })).status, SchoolMembershipStatus.SUSPENDED);
  const targetHomeMembership = await prisma.schoolMembership.findFirst({
    where: { schoolId: additionalSchool.id, email: teacherEmail, role: SchoolMembershipRole.TEACHER },
    select: { id: true, status: true },
  });
  assert.equal(targetHomeMembership.status, SchoolMembershipStatus.ACTIVE);
  await assert.rejects(
    () => applications.verifyMembership(school.slug, "teacher", verifiedTeacher),
    (error) => error?.getStatus?.() === 403,
  );
  console.log("PASS ending a home membership revokes grants and permits a verified transfer to a new home school");

  const rejectedApplicantEmail = `rejected-${randomUUID()}@example.test`;
  const rejectedApplicant = await auth.createUserWithPassword(rejectedApplicantEmail, `Local-test-${randomUUID()}!`);
  authUserIds.push(rejectedApplicant.id);
  const rejectedUser = {
    id: rejectedApplicant.id,
    email: rejectedApplicantEmail,
    emailConfirmedAt: new Date().toISOString(),
  };
  const rejectedApplication = await applications.submitApplication(rejectedUser, {
    organisationName: `Rejected Organisation ${schoolSlug}`,
    schoolName: `Rejected School ${schoolSlug}`,
    firstCampusName: "Main Campus",
    schoolAddress: "13 Test Avenue, Central Area",
    location: "Abuja",
    schoolType: "Primary school",
    ownershipType: "Community/NGO",
    contactName: "Local Rejected Applicant",
    contactPhone: "+234 800 000 0001",
    administratorEmail: rejectedApplicantEmail,
  });
  applicationIds.push(rejectedApplication.id);
  await applications.rejectApplication(rejectedApplication.id, "Local test rejection", verifiedApplicant);
  const rejectedRecord = await prisma.schoolApplication.findUnique({
    where: { id: rejectedApplication.id },
    select: { status: true, organisationId: true, schoolId: true },
  });
  assert.equal(rejectedRecord.status, SchoolApplicationStatus.REJECTED);
  assert.equal(rejectedRecord.organisationId, null);
  assert.equal(rejectedRecord.schoolId, null);
  assert.equal(await applications.getSchoolPortal(`rejected-school-${schoolSlug}`), null);
  console.log("PASS rejected application records its reason and provisions no organisation or school");
} finally {
  const schoolIds = [schoolId, ...additionalSchoolIds, ...externalSchoolIds].filter(Boolean);
  const memberIds = schoolIds.length
    ? (await prisma.schoolMembership.findMany({ where: { schoolId: { in: schoolIds } }, select: { id: true } })).map(({ id }) => id)
    : [];
  const entityIds = [...applicationIds, organisationId, ...schoolIds, ...memberIds, ...campusIds, ...grantIds].filter(Boolean);
  if (entityIds.length) await prisma.auditEvent.deleteMany({ where: { entityId: { in: entityIds } } });
  if (applicationIds.length) await prisma.schoolApplication.deleteMany({ where: { id: { in: applicationIds } } });
  if (schoolIds.length) await prisma.school.deleteMany({ where: { id: { in: schoolIds } } });
  if (organisationId) await prisma.organisation.deleteMany({ where: { id: organisationId } });
  if (externalOrganisationIds.length) {
    await prisma.organisation.deleteMany({ where: { id: { in: externalOrganisationIds } } });
  }
  await prisma.profile.deleteMany({ where: { authUserId: { in: authUserIds } } });
  for (const authUserId of authUserIds.reverse()) {
    try {
      await auth.deleteUser(authUserId);
    } catch {
      // The applicant account is local-only; database cleanup still runs if an Auth user was already removed.
    }
  }
  await prisma.$disconnect();
}
