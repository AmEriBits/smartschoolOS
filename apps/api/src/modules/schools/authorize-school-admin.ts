import { ForbiddenException, NotFoundException } from "@nestjs/common";
import {
  OrganisationMembershipStatus,
  SchoolMembershipStatus,
  SchoolStatus,
} from "@prisma/client";
import type { AuthenticatedUser } from "../../auth/authenticated-user";
import { PrismaService } from "../../database/prisma.service";

export async function authorizeSchoolAdmin(
  prisma: PrismaService,
  schoolSlug: string,
  user: AuthenticatedUser,
) {
  if (!user.emailConfirmedAt) {
    throw new ForbiddenException("Verify your email address before managing school records.");
  }

  const school = await prisma.school.findUnique({
    where: { slug: schoolSlug },
    select: { id: true, organisationId: true, name: true, slug: true, status: true },
  });
  if (!school || school.status === SchoolStatus.SUSPENDED) {
    throw new NotFoundException("School workspace not found.");
  }

  const [schoolMembership, organisationMembership] = await Promise.all([
    prisma.schoolMembership.findFirst({
      where: {
        schoolId: school.id,
        authUserId: user.id,
        status: SchoolMembershipStatus.ACTIVE,
        roleAssignments: {
          some: {
            role: {
              code: "SCHOOL_ADMIN",
              permissions: { some: { permission: { code: "school.manage" } } },
            },
          },
        },
      },
      select: { id: true },
    }),
    prisma.organisationMembership.findFirst({
      where: {
        organisationId: school.organisationId,
        authUserId: user.id,
        status: OrganisationMembershipStatus.ACTIVE,
        roleAssignments: {
          some: {
            role: {
              code: "ORGANISATION_ADMIN",
              permissions: { some: { permission: { code: "school.manage" } } },
            },
          },
        },
      },
      select: { id: true },
    }),
  ]);
  if (!schoolMembership && !organisationMembership) {
    throw new ForbiddenException("An active school administrator membership is required.");
  }

  return school;
}
