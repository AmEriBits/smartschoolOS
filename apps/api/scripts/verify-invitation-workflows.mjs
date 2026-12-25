import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PrismaClient, InvitationStatus, SchoolMembershipRole, SchoolMembershipStatus } from "@prisma/client";
import { SchoolPeopleService } from "../dist/modules/school-setup/school-people.service.js";
import { SchoolApplicationService } from "../dist/modules/schools/school-application.service.js";
import { InvitationExpiryService } from "../dist/modules/school-setup/invitation-expiry.service.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("Set DATABASE_URL to the isolated local invitation test database.");
const parsedDatabaseUrl = new URL(databaseUrl);
if (!["localhost", "127.0.0.1", "::1"].includes(parsedDatabaseUrl.hostname) || parsedDatabaseUrl.pathname !== "/smartschools_invitation_test") {
  throw new Error("Safety check failed: this verification script only runs against localhost/smartschools_invitation_test.");
}
if (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY) {
  throw new Error("Unset Supabase secret variables before running local workflow verification.");
}

const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
const organisationIds = [];
const schoolIds = [];
const membershipIds = [];
const authUserIds = [];
const applicationIds = [];
const deliveries = [];
const invitedUsers = new Map();

const fakeAuth = {
  async inviteUserByEmail(email, redirectTo) {
    if (email === "delivery-failure@example.test") throw new Error("Mock invitation provider failure");
    const user = { id: randomUUID() };
    deliveries.push({ email, redirectTo });
    invitedUsers.set(email, user);
    authUserIds.push(user.id);
    return user;
  },
};
const config = {
  get(name) {
    return {
      SCHOOL_PORTAL_ORIGIN: "http://localhost:3001",
      WEB_ORIGIN: "http://localhost:3001",
    }[name];
  },
};
const people = new SchoolPeopleService(prisma, fakeAuth, config);
const applications = new SchoolApplicationService(prisma, fakeAuth, config);
const expiry = new InvitationExpiryService(prisma);

async function createSchool(label, status = "ACTIVE", discoverable = false) {
  const organisation = await prisma.organisation.create({
    data: { name: `Workflow Test ${label}`, slug: `workflow-test-${label}-${randomUUID().slice(0, 8)}` },
  });
  organisationIds.push(organisation.id);
  const school = await prisma.school.create({
    data: {
      organisationId: organisation.id,
      name: `Workflow Test School ${label}`,
      slug: `workflow-test-${label}-${randomUUID().slice(0, 8)}`,
      schoolCode: `WT${randomUUID().replaceAll("-", "").slice(0, 8).toUpperCase()}`,
      location: "Local test environment",
      schoolType: "Test",
      status,
      discoverable,
    },
  });
  schoolIds.push(school.id);
  const authUserId = randomUUID();
  authUserIds.push(authUserId);
  const email = `admin-${label}-${randomUUID().slice(0, 8)}@example.test`;
  const membership = await prisma.schoolMembership.create({
    data: {
      schoolId: school.id,
      authUserId,
      email,
      role: SchoolMembershipRole.SCHOOL_ADMIN,
      status: SchoolMembershipStatus.ACTIVE,
      roleAssignments: { create: { role: { connect: { code: "SCHOOL_ADMIN" } } } },
    },
    select: { id: true },
  });
  membershipIds.push(membership.id);
  return {
    school,
    actor: { id: authUserId, email, emailConfirmedAt: new Date().toISOString() },
  };
}

async function currentInvite(schoolId, email) {
  const membership = await prisma.schoolMembership.findUnique({
    where: { schoolId_email_role: { schoolId, email, role: SchoolMembershipRole.TEACHER } },
    select: { id: true, status: true },
  });
  assert.ok(membership, `expected membership for ${email}`);
  membershipIds.push(membership.id);
  const invitation = await prisma.invitation.findFirst({
    where: { schoolMembershipId: membership.id },
    orderBy: { createdAt: "desc" },
  });
  assert.ok(invitation, `expected invitation for ${email}`);
  return { membership, invitation };
}

function applicationInput(label, email) {
  return {
    organisationName: `${label} Organisation ${randomUUID()}`,
    schoolName: `${label} School ${randomUUID()}`,
    firstCampusName: "Main Campus",
    schoolAddress: "1 Test Avenue",
    location: "Local test environment",
    schoolType: "Primary school",
    ownershipType: "Private",
    contactName: "Local Test Applicant",
    contactPhone: "+234 800 000 0000",
    administratorEmail: email,
  };
}

try {
  const schoolA = await createSchool("A");
  const schoolB = await createSchool("B");

  const orphanOwnerId = randomUUID();
  const orphanApplicant = {
    id: randomUUID(),
    email: `orphan-profile-${randomUUID()}@example.test`,
    emailConfirmedAt: new Date().toISOString(),
  };
  authUserIds.push(orphanOwnerId, orphanApplicant.id);
  await prisma.profile.create({
    data: { authUserId: orphanOwnerId, email: orphanApplicant.email },
  });
  const reclaimedApplication = await applications.submitApplication(
    orphanApplicant,
    applicationInput("Orphan Recovery", orphanApplicant.email),
  );
  applicationIds.push(reclaimedApplication.id);
  assert.equal(
    (await prisma.profile.findUnique({
      where: { email: orphanApplicant.email },
      select: { authUserId: true },
    }))?.authUserId,
    orphanApplicant.id,
  );
  assert.equal(
    await prisma.schoolApplication.count({
      where: { applicantAuthId: orphanApplicant.id },
    }),
    1,
  );
  console.log("PASS verified applicant reclaims an unlinked profile left by a deleted auth user");

  const profileOwnerId = randomUUID();
  const conflictingApplicant = {
    id: randomUUID(),
    email: `profile-conflict-${randomUUID()}@example.test`,
    emailConfirmedAt: new Date().toISOString(),
  };
  authUserIds.push(profileOwnerId, conflictingApplicant.id);
  await prisma.profile.create({
    data: { authUserId: profileOwnerId, email: conflictingApplicant.email },
  });
  const conflictingMembership = await prisma.schoolMembership.create({
    data: {
      schoolId: schoolA.school.id,
      authUserId: profileOwnerId,
      profileId: (await prisma.profile.findUniqueOrThrow({
        where: { email: conflictingApplicant.email },
        select: { id: true },
      })).id,
      email: conflictingApplicant.email,
      role: SchoolMembershipRole.TEACHER,
      status: SchoolMembershipStatus.ACTIVE,
    },
    select: { id: true },
  });
  membershipIds.push(conflictingMembership.id);
  await assert.rejects(
    applications.submitApplication(
      conflictingApplicant,
      applicationInput("Profile Conflict", conflictingApplicant.email),
    ),
    (error) => {
      assert.equal(error.getStatus(), 409);
      assert.match(error.message, /linked to SmartSchools school or family records/i);
      return true;
    },
  );
  assert.equal(
    (await prisma.profile.findUnique({
      where: { email: conflictingApplicant.email },
      select: { authUserId: true },
    }))?.authUserId,
    profileOwnerId,
  );
  assert.equal(
    await prisma.schoolApplication.count({
      where: { applicantAuthId: conflictingApplicant.id },
    }),
    0,
  );
  console.log("PASS profile with school access is not reassigned to another auth user");

  const privatePortal = await applications.getSchoolPortal(schoolA.school.slug);
  assert.equal(privatePortal?.discoverable, false);
  assert.equal(
    (await applications.listDiscoverableSchools()).some(({ id }) => id === schoolA.school.id),
    false,
  );
  const privateAdminAccess = await applications.verifyMembership(schoolA.school.slug, "school-admin", schoolA.actor);
  assert.equal(privateAdminAccess.allowed, true);
  console.log("PASS private school portal resolves directly, stays out of directory, and still checks membership");

  const privateOnboarding = await createSchool("private-onboarding", "ONBOARDING");
  assert.ok(await applications.getSchoolPortal(privateOnboarding.school.slug));
  const privateActivation = await applications.activateSchool(
    privateOnboarding.school.id,
    privateOnboarding.actor,
    false,
  );
  assert.equal(privateActivation.discoverable, false);
  assert.equal(
    (await prisma.school.findUnique({ where: { id: privateOnboarding.school.id } })).status,
    "ACTIVE",
  );
  assert.equal(
    (await applications.listDiscoverableSchools()).some(({ id }) => id === privateOnboarding.school.id),
    false,
  );
  await applications.suspendSchool(privateOnboarding.school.id, privateOnboarding.actor);
  const privateReactivation = await applications.reactivateSchool(privateOnboarding.school.id, privateOnboarding.actor);
  assert.equal(privateReactivation.discoverable, false);

  const publicOnboarding = await createSchool("public-onboarding", "ONBOARDING");
  const publicActivation = await applications.activateSchool(
    publicOnboarding.school.id,
    publicOnboarding.actor,
    true,
  );
  assert.equal(publicActivation.discoverable, true);
  assert.equal(
    (await applications.listDiscoverableSchools()).some(({ id }) => id === publicOnboarding.school.id),
    true,
  );
  await applications.suspendSchool(publicOnboarding.school.id, publicOnboarding.actor);
  const publicReactivation = await applications.reactivateSchool(publicOnboarding.school.id, publicOnboarding.actor);
  assert.equal(publicReactivation.discoverable, true);
  console.log("PASS activation visibility choice is respected and preserved through suspension/reactivation");

  const deliveredEmail = `delivery-${randomUUID()}@example.test`;
  const deliveryResult = await people.inviteTeacher(schoolA.school.slug, schoolA.actor, { email: deliveredEmail });
  assert.equal(deliveryResult.status, SchoolMembershipStatus.INVITED);
  assert.deepEqual(deliveries.at(-1), {
    email: deliveredEmail,
    redirectTo: `http://localhost:3001/s/${schoolA.school.slug}/workspace/teacher`,
  });
  const delivered = await currentInvite(schoolA.school.id, deliveredEmail);
  assert.equal(delivered.membership.status, SchoolMembershipStatus.INVITED);
  assert.equal(delivered.invitation.status, InvitationStatus.SENT);
  console.log("PASS invitation provider called and SENT state persisted (provider mocked; no email sent)");

  const wrongTenantUser = { ...schoolB.actor };
  await assert.rejects(
    () => applications.acceptInvitation(schoolA.school.slug, "teacher", wrongTenantUser),
    (error) => error?.getStatus?.() === 403,
  );
  await assert.rejects(
    () => people.listPeople(schoolA.school.slug, schoolB.actor),
    (error) => error?.getStatus?.() === 403,
  );
  await assert.rejects(
    () => people.revokeInvitation(schoolB.school.slug, schoolB.actor, delivered.invitation.id),
    (error) => error?.getStatus?.() === 404,
  );
  assert.equal((await prisma.invitation.findUnique({ where: { id: delivered.invitation.id } })).status, InvitationStatus.SENT);
  console.log("PASS cross-school accept, people access, and invitation revoke are denied");

  const invitedUser = invitedUsers.get(deliveredEmail);
  const accepted = await applications.acceptInvitation(schoolA.school.slug, "teacher", {
    id: invitedUser.id,
    email: deliveredEmail,
    emailConfirmedAt: new Date().toISOString(),
  });
  assert.equal(accepted.newlyAccepted, true);
  assert.equal((await prisma.schoolMembership.findUnique({ where: { id: delivered.membership.id } })).status, SchoolMembershipStatus.ACTIVE);
  assert.equal((await prisma.invitation.findUnique({ where: { id: delivered.invitation.id } })).status, InvitationStatus.ACCEPTED);
  console.log("PASS matching verified invitee accepts and membership activates");

  const expiringEmail = `expiry-${randomUUID()}@example.test`;
  await people.inviteTeacher(schoolA.school.slug, schoolA.actor, { email: expiringEmail });
  const expiring = await currentInvite(schoolA.school.id, expiringEmail);
  await prisma.invitation.update({ where: { id: expiring.invitation.id }, data: { expiresAt: new Date(Date.now() - 60_000) } });
  await expiry.runNow();
  assert.equal((await prisma.invitation.findUnique({ where: { id: expiring.invitation.id } })).status, InvitationStatus.EXPIRED);
  assert.equal((await prisma.schoolMembership.findUnique({ where: { id: expiring.membership.id } })).status, SchoolMembershipStatus.INVITE_FAILED);
  await assert.rejects(
    () => applications.acceptInvitation(schoolA.school.slug, "teacher", {
      id: invitedUsers.get(expiringEmail).id,
      email: expiringEmail,
      emailConfirmedAt: new Date().toISOString(),
    }),
    (error) => error?.getStatus?.() === 410,
  );
  console.log("PASS expired invitation is marked and cannot be accepted");

  const revokedEmail = `revoke-${randomUUID()}@example.test`;
  await people.inviteTeacher(schoolA.school.slug, schoolA.actor, { email: revokedEmail });
  const revoked = await currentInvite(schoolA.school.id, revokedEmail);
  const revokeResult = await people.revokeInvitation(schoolA.school.slug, schoolA.actor, revoked.invitation.id);
  assert.equal(revokeResult.status, InvitationStatus.REVOKED);
  assert.equal((await prisma.schoolMembership.findUnique({ where: { id: revoked.membership.id } })).status, SchoolMembershipStatus.INVITE_FAILED);
  await assert.rejects(
    () => applications.acceptInvitation(schoolA.school.slug, "teacher", {
      id: invitedUsers.get(revokedEmail).id,
      email: revokedEmail,
      emailConfirmedAt: new Date().toISOString(),
    }),
    (error) => error?.getStatus?.() === 410,
  );
  console.log("PASS revoked invitation cannot be accepted");

  const failedEmail = "delivery-failure@example.test";
  await assert.rejects(() => people.inviteTeacher(schoolA.school.slug, schoolA.actor, { email: failedEmail }));
  const failed = await currentInvite(schoolA.school.id, failedEmail);
  assert.equal(failed.membership.status, SchoolMembershipStatus.INVITE_FAILED);
  assert.equal(failed.invitation.status, InvitationStatus.FAILED);
  console.log("PASS provider failure is recorded and membership is not activated");
} finally {
  await prisma.auditEvent.deleteMany({
    where: {
      OR: [
        { actorAuthId: { in: authUserIds } },
        { entityId: { in: [...membershipIds, ...schoolIds, ...applicationIds] } },
      ],
    },
  });
  await prisma.schoolApplication.deleteMany({ where: { id: { in: applicationIds } } });
  await prisma.school.deleteMany({ where: { id: { in: schoolIds } } });
  await prisma.organisation.deleteMany({ where: { id: { in: organisationIds } } });
  await prisma.profile.deleteMany({ where: { authUserId: { in: authUserIds } } });
  await prisma.$disconnect();
}
