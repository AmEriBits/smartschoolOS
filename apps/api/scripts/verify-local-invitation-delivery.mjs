import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { PrismaClient, SchoolMembershipRole, SchoolMembershipStatus } from "@prisma/client";
import { SupabaseAuthService } from "../dist/auth/supabase-auth.service.js";
import { SchoolPeopleService } from "../dist/modules/school-setup/school-people.service.js";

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
assert.equal(new URL(local.API_URL).hostname, "127.0.0.1", "Refusing to send an invitation outside local Supabase.");
assert.equal(new URL(local.MAILPIT_URL).hostname, "127.0.0.1", "Refusing to inspect a non-local mail inbox.");

const email = `local-invitation-${randomUUID()}@example.test`;
const schoolSlug = `local-invitation-${randomUUID().slice(0, 8)}`;
const authUserId = randomUUID();
const config = {
  get(name) {
    return {
      SUPABASE_URL: local.API_URL,
      SUPABASE_SERVICE_ROLE_KEY: local.SERVICE_ROLE_KEY,
      SCHOOL_PORTAL_ORIGIN: "http://localhost:3001",
      WEB_ORIGIN: "http://localhost:3001",
    }[name];
  },
};
const auth = new SupabaseAuthService(config);
const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
const people = new SchoolPeopleService(prisma, auth, config);
let organisationId;
let schoolId;
let invitedUser;

try {
  const organisation = await prisma.organisation.create({
    data: { name: "Local invitation delivery test", slug: `${schoolSlug}-org` },
    select: { id: true },
  });
  organisationId = organisation.id;
  const school = await prisma.school.create({
    data: {
      organisationId,
      name: "Local Invitation Delivery Test School",
      slug: schoolSlug,
      schoolCode: `LT${randomUUID().replaceAll("-", "").slice(0, 8).toUpperCase()}`,
      location: "Local test environment",
      schoolType: "Test",
      status: "ACTIVE",
      discoverable: false,
    },
    select: { id: true, slug: true },
  });
  schoolId = school.id;
  const actorEmail = `local-admin-${randomUUID()}@example.test`;
  await prisma.schoolMembership.create({
    data: {
      schoolId,
      authUserId,
      email: actorEmail,
      role: SchoolMembershipRole.SCHOOL_ADMIN,
      status: SchoolMembershipStatus.ACTIVE,
      roleAssignments: { create: { role: { connect: { code: "SCHOOL_ADMIN" } } } },
    },
  });
  const actor = { id: authUserId, email: actorEmail, emailConfirmedAt: new Date().toISOString() };
  const redirectTo = `http://localhost:3001/s/${school.slug}/workspace/teacher`;
  const result = await people.inviteTeacher(school.slug, actor, { email });
  assert.equal(result.status, SchoolMembershipStatus.INVITED);
  const membership = await prisma.schoolMembership.findUnique({
    where: { schoolId_email_role: { schoolId, email, role: SchoolMembershipRole.TEACHER } },
    select: { id: true, status: true, authUserId: true },
  });
  assert.equal(membership?.status, SchoolMembershipStatus.INVITED);
  invitedUser = { id: membership.authUserId };
  const invitation = await prisma.invitation.findFirst({
    where: { schoolMembershipId: membership.id },
    orderBy: { createdAt: "desc" },
    select: { status: true },
  });
  assert.equal(invitation?.status, "SENT");

  let matchedMessage;
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const response = await fetch(`${local.MAILPIT_URL}/api/v1/messages?limit=100`);
    assert.equal(response.ok, true, `Mailpit returned HTTP ${response.status}.`);
    const inbox = await response.json();
    matchedMessage = inbox.messages?.find((message) =>
      JSON.stringify(message.To ?? message.to ?? []).toLowerCase().includes(email.toLowerCase()),
    );
    if (matchedMessage) break;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  assert.ok(matchedMessage, `No invitation email for ${email} arrived in local Mailpit.`);
  const messageId = matchedMessage.ID ?? matchedMessage.id;
  assert.ok(messageId, "Mailpit did not return an invitation message ID.");
  const detailResponse = await fetch(`${local.MAILPIT_URL}/api/v1/message/${encodeURIComponent(messageId)}`);
  assert.equal(detailResponse.ok, true, `Mailpit message details returned HTTP ${detailResponse.status}.`);
  const message = await detailResponse.json();
  const content = `${message.Subject ?? ""}\n${message.Text ?? ""}\n${message.HTML ?? ""}`;
  assert.match(content, /invitation|invite/i, "Email content did not look like a school invitation.");
  assert.ok(content.includes(redirectTo), "Invitation email does not contain the expected teacher portal callback.");
  console.log("PASS school people service called Supabase Auth, saved SENT, and delivered the email to local Mailpit.");
  console.log("PASS invitation email includes the expected localhost teacher portal callback.");
} finally {
  if (invitedUser?.id) await auth.deleteUser(invitedUser.id);
  if (schoolId) {
    const memberships = await prisma.schoolMembership.findMany({ where: { schoolId }, select: { id: true } });
    await prisma.auditEvent.deleteMany({ where: { entityId: { in: memberships.map(({ id }) => id) } } });
    await prisma.school.delete({ where: { id: schoolId } });
  }
  if (organisationId) await prisma.organisation.delete({ where: { id: organisationId } });
  await prisma.profile.deleteMany({ where: { authUserId } });
  await prisma.$disconnect();
}
