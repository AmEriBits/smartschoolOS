import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { PrismaClient, SchoolApplicationStatus, SchoolMembershipRole, SchoolMembershipStatus } from "@prisma/client";
import { createClient } from "@supabase/supabase-js";
import { SupabaseAuthService } from "../dist/auth/supabase-auth.service.js";
import { SchoolApplicationService } from "../dist/modules/schools/school-application.service.js";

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
const authUserIds = [];
const applicationIds = [];
let organisationId;
let schoolId;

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

  assert.equal(await applications.getDiscoverableSchool(school.slug), null);
  const activated = await applications.activateSchool(schoolId, verifiedApplicant);
  assert.equal(activated.id, schoolId);
  assert.equal((await applications.getDiscoverableSchool(school.slug))?.id, schoolId);
  const publicSchool = await applications.listDiscoverableSchools(school.schoolCode);
  assert.equal(publicSchool.some((entry) => entry.id === schoolId), true);
  console.log("PASS school stays private until activation, then appears in public directory search");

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
  assert.equal(await applications.getDiscoverableSchool(`rejected-school-${schoolSlug}`), null);
  console.log("PASS rejected application records its reason and provisions no organisation or school");
} finally {
  const memberIds = schoolId
    ? (await prisma.schoolMembership.findMany({ where: { schoolId }, select: { id: true } })).map(({ id }) => id)
    : [];
  const entityIds = [...applicationIds, organisationId, schoolId, ...memberIds].filter(Boolean);
  if (entityIds.length) await prisma.auditEvent.deleteMany({ where: { entityId: { in: entityIds } } });
  if (applicationIds.length) await prisma.schoolApplication.deleteMany({ where: { id: { in: applicationIds } } });
  if (schoolId) await prisma.school.deleteMany({ where: { id: schoolId } });
  if (organisationId) await prisma.organisation.deleteMany({ where: { id: organisationId } });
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
