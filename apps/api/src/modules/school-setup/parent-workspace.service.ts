import { ForbiddenException, NotFoundException, Injectable } from "@nestjs/common";
import { EnrollmentStatus, SchoolMembershipRole, SchoolMembershipStatus, SchoolStatus } from "@prisma/client";
import type { AuthenticatedUser } from "../../auth/authenticated-user";
import { PrismaService } from "../../database/prisma.service";

@Injectable()
export class ParentWorkspaceService {
  constructor(private readonly prisma: PrismaService) {}

  async getWorkspace(schoolSlug: string, user: AuthenticatedUser) {
    if (!user.emailConfirmedAt) throw new ForbiddenException("Verify your email before viewing linked students.");
    const school = await this.prisma.school.findUnique({
      where: { slug: schoolSlug },
      select: { id: true, name: true, slug: true, status: true },
    });
    if (!school || school.status === SchoolStatus.SUSPENDED) throw new NotFoundException("School workspace not found.");
    if (school.status !== SchoolStatus.ACTIVE) throw new ForbiddenException("Family access is available when the school is active.");

    const membership = await this.prisma.schoolMembership.findFirst({
      where: {
        schoolId: school.id,
        authUserId: user.id,
        role: SchoolMembershipRole.PARENT,
        status: SchoolMembershipStatus.ACTIVE,
        roleAssignments: {
          some: {
            role: {
              code: "PARENT",
              permissions: { some: { permission: { code: "guardian.child.read" } } },
            },
          },
        },
      },
      select: {
        guardianRelationships: {
          where: { schoolId: school.id, status: "ACTIVE" },
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            relationship: true,
            permissions: true,
            student: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                studentNumber: true,
                discipline: { where: { schoolId: school.id }, orderBy: { suspendedAt: "desc" }, take: 20,
                  select: { id: true, kind: true, notice: true, suspendedAt: true, endsAt: true, reviewedAt: true, reviewOutcome: true,
                    appeals: { where: { guardianAuthId: user.id }, select: { id: true, status: true, decisionNote: true } } } },
                familyUpdates: { where: { schoolId: school.id }, orderBy: { createdAt: "desc" }, take: 20,
                  select: { id: true, kind: true, title: true, message: true, createdAt: true } },
                enrollments: {
                  where: { schoolId: school.id, status: EnrollmentStatus.ACTIVE },
                  orderBy: { academicYear: { startsOn: "desc" } },
                  select: {
                    id: true,
                    academicYear: { select: { name: true } },
                    classArm: { select: { name: true, grade: { select: { name: true } }, campus: { select: { name: true } } } },
                  },
                },
              },
            },
          },
        },
      },
    });
    if (!membership) throw new ForbiddenException("An active parent membership is required at this school.");

    return {
      school: { id: school.id, name: school.name, slug: school.slug },
      children: membership.guardianRelationships.map((link) => {
        const permissions = link.permissions as Record<string, boolean>;
        return {
          relationshipId: link.id,
          relationship: link.relationship,
          permissions,
          student: {
            id: link.student.id,
            firstName: link.student.firstName,
            lastName: link.student.lastName,
            cases: permissions.communication ? link.student.discipline : [],
            updates: permissions.communication ? link.student.familyUpdates : [],
            ...(permissions.academic ? { studentNumber: link.student.studentNumber } : {}),
            enrollments: permissions.academic ? link.student.enrollments : [],
          },
        };
      }),
    };
  }

  async getFamilyWorkspace(user: AuthenticatedUser) {
    if (!user.emailConfirmedAt) {
      throw new ForbiddenException("Verify your email before viewing linked students.");
    }

    const memberships = await this.prisma.schoolMembership.findMany({
      where: {
        authUserId: user.id,
        role: SchoolMembershipRole.PARENT,
        status: SchoolMembershipStatus.ACTIVE,
        school: { status: SchoolStatus.ACTIVE },
        roleAssignments: {
          some: {
            role: {
              code: "PARENT",
              permissions: { some: { permission: { code: "guardian.child.read" } } },
            },
          },
        },
      },
      orderBy: { school: { name: "asc" } },
      select: {
        school: { select: { id: true, name: true, slug: true } },
        guardianRelationships: {
          where: { status: "ACTIVE" },
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            relationship: true,
            permissions: true,
            student: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                studentNumber: true,
                discipline: { orderBy: { suspendedAt: "desc" }, take: 20,
                  select: { id: true, schoolId: true, kind: true, notice: true, suspendedAt: true, endsAt: true, reviewedAt: true, reviewOutcome: true,
                    appeals: { where: { guardianAuthId: user.id }, select: { id: true, status: true, decisionNote: true } } } },
                familyUpdates: { orderBy: { createdAt: "desc" }, take: 20,
                  select: { id: true, schoolId: true, kind: true, title: true, message: true, createdAt: true } },
                enrollments: {
                  where: { status: EnrollmentStatus.ACTIVE },
                  orderBy: { academicYear: { startsOn: "desc" } },
                  select: {
                    id: true,
                    academicYear: { select: { name: true } },
                    classArm: {
                      select: {
                        name: true,
                        grade: { select: { name: true } },
                        campus: { select: { name: true } },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    const children = memberships.flatMap((membership) =>
      membership.guardianRelationships.map((link) => {
        const permissions = link.permissions as Record<string, boolean>;
        return {
          school: membership.school,
          relationshipId: link.id,
          relationship: link.relationship,
          permissions,
          student: {
            id: link.student.id,
            firstName: link.student.firstName,
            lastName: link.student.lastName,
            cases: permissions.communication ? link.student.discipline.filter((record) => record.schoolId === membership.school.id) : [],
            updates: permissions.communication ? link.student.familyUpdates.filter((update) => update.schoolId === membership.school.id) : [],
            ...(permissions.academic ? { studentNumber: link.student.studentNumber } : {}),
            enrollments: permissions.academic ? link.student.enrollments : [],
          },
        };
      }),
    );
    return { children };
  }
}
