import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import {
  EnrollmentStatus,
  SchoolMembershipStatus,
  SchoolStatus,
  TeacherAssignmentStatus,
  TeacherClassworkStatus,
} from "@prisma/client";
import type { AuthenticatedUser } from "../../auth/authenticated-user";
import { PrismaService } from "../../database/prisma.service";
import type { CreateTeacherClassworkDto } from "./teacher-workspace.dto";

@Injectable()
export class TeacherWorkspaceService {
  constructor(private readonly prisma: PrismaService) {}

  async getWorkspace(schoolSlug: string, user: AuthenticatedUser) {
    const access = await this.authorizeTeacher(schoolSlug, user, true);
    const { school, membership } = access;
    if (access.accessMode === "READ_ONLY") {
      const classes = access.grant.classArms.map(({ classArm }) => classArm);
      const rosters = access.grant.includeClassRosters && classes.length
        ? await this.prisma.studentEnrollment.findMany({
            where: {
              schoolId: school.id,
              status: EnrollmentStatus.ACTIVE,
              classArmId: { in: classes.map((classArm) => classArm.id) },
              student: { schoolId: school.id },
            },
            orderBy: [{ student: { lastName: "asc" } }, { student: { firstName: "asc" } }],
            select: {
              classArmId: true,
              student: { select: { id: true, firstName: true, lastName: true, studentNumber: true } },
            },
          })
        : [];
      const rosterByClassArm = new Map<string, typeof rosters>();
      for (const enrollment of rosters) {
        const classRoster = rosterByClassArm.get(enrollment.classArmId) ?? [];
        classRoster.push(enrollment);
        rosterByClassArm.set(enrollment.classArmId, classRoster);
      }
      return {
        school: { id: school.id, name: school.name, slug: school.slug },
        teacher: { id: membership.id, email: membership.email },
        accessMode: access.accessMode,
        assignments: [],
        readOnlyAccess: {
          expiresAt: access.grant.expiresAt,
          campuses: access.grant.campuses.map(({ campus }) => campus),
          classes: classes.map((classArm) => ({
            ...classArm,
            ...(access.grant.includeClassRosters
              ? { students: (rosterByClassArm.get(classArm.id) ?? []).map(({ student }) => student) }
              : {}),
          })),
          includeClassRosters: access.grant.includeClassRosters,
        },
      };
    }

    const assignments = await this.prisma.teacherAssignment.findMany({
      where: {
        schoolId: school.id,
        teacherMembershipId: membership.id,
        status: TeacherAssignmentStatus.ACTIVE,
        subjectOffering: { schoolId: school.id },
        OR: [{ placementId: null }, { placement: { cancelledAt: null, startsAt: { lte: new Date() }, status: "APPROVED", OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }] } }],
      },
      orderBy: [
        { subjectOffering: { term: { startsOn: "desc" } } },
        { subjectOffering: { subject: { name: "asc" } } },
        { subjectOffering: { classArm: { name: "asc" } } },
      ],
      select: {
        id: true,
        subjectOffering: {
          select: {
            subject: { select: { id: true, name: true, code: true } },
            term: {
              select: {
                id: true,
                name: true,
                startsOn: true,
                endsOn: true,
                academicYear: { select: { id: true, name: true } },
              },
            },
            classArm: {
              select: {
                id: true,
                name: true,
                grade: { select: { name: true } },
                campus: { select: { name: true } },
                academicYear: { select: { id: true, name: true } },
                _count: {
                  select: {
                    studentEnrollments: { where: { status: EnrollmentStatus.ACTIVE } },
                  },
                },
              },
            },
            _count: {
              select: {
                teacherAssignments: { where: { status: TeacherAssignmentStatus.ACTIVE } },
              },
            },
          },
        },
        _count: { select: { classwork: true } },
      },
    });
    const schoolAccessGrants = await this.prisma.teacherSchoolAccessGrant.findMany({
      where: {
        teacherMembershipId: membership.id,
        revokedAt: null,
        expiresAt: { gt: new Date() },
        targetSchool: { status: SchoolStatus.ACTIVE },
      },
      orderBy: { expiresAt: "asc" },
      select: {
        id: true,
        expiresAt: true,
        targetSchool: { select: { name: true, slug: true } },
        campuses: { select: { campus: { select: { id: true, name: true } } } },
        classArms: {
          select: {
            classArm: {
              select: {
                id: true,
                name: true,
                grade: { select: { name: true } },
                campus: { select: { name: true } },
                academicYear: { select: { name: true } },
              },
            },
          },
        },
        includeClassRosters: true,
      },
    });

    const placements = await this.prisma.teacherPlacement.findMany({
      where: { teacherMembershipId: membership.id, cancelledAt: null, status: "APPROVED", OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }],
        school: { status: SchoolStatus.ACTIVE }, assignment: { status: TeacherAssignmentStatus.ACTIVE } },
      select: { id: true, startsAt: true, endsAt: true, kind: true, school: { select: { name: true, slug: true } } },
      orderBy: { startsAt: "asc" },
    });
    return {
      school: { id: school.id, name: school.name, slug: school.slug },
      teacher: { id: membership.id, email: membership.email },
      accessMode: access.accessMode,
      assignments,
      schoolAccessGrants,
      placements: placements.map((placement) => ({ ...placement, active: placement.startsAt <= new Date() })),
    };
  }

  async getAssignment(
    schoolSlug: string,
    assignmentId: string,
    user: AuthenticatedUser,
  ) {
    const { school, membership } = await this.authorizeTeacher(schoolSlug, user);
    const assignment = await this.findTeacherAssignment(
      school.id,
      membership.id,
      assignmentId,
    );

    const [roster, classwork] = await Promise.all([
      this.prisma.studentEnrollment.findMany({
        where: {
          schoolId: school.id,
          student: { schoolId: school.id },
          status: EnrollmentStatus.ACTIVE,
          classArmId: assignment.subjectOffering.classArm.id,
          academicYearId: assignment.subjectOffering.classArm.academicYear.id,
        },
        orderBy: [
          { student: { lastName: "asc" } },
          { student: { firstName: "asc" } },
        ],
        select: {
          id: true,
          student: {
            select: { id: true, firstName: true, lastName: true, studentNumber: true },
          },
        },
      }),
      this.prisma.teacherClasswork.findMany({
        where: {
          schoolId: school.id,
          teacherMembershipId: membership.id,
          teacherAssignmentId: assignment.id,
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    return { assignment, roster, classwork };
  }

  async createClasswork(
    schoolSlug: string,
    assignmentId: string,
    user: AuthenticatedUser,
    input: CreateTeacherClassworkDto,
  ) {
    const { school, membership } = await this.authorizeTeacher(schoolSlug, user);
    const assignment = await this.findTeacherAssignment(
      school.id,
      membership.id,
      assignmentId,
    );
    const title = input.title.trim();
    const content = input.content.trim();
    if (!title || !content) {
      throw new BadRequestException("Enter a title and lesson or task details.");
    }

    const dueAt = input.dueAt ? new Date(input.dueAt) : undefined;
    if (dueAt && Number.isNaN(dueAt.getTime())) {
      throw new BadRequestException("Enter a valid due date.");
    }

    return this.prisma.$transaction(async (transaction) => {
      const classwork = await transaction.teacherClasswork.create({
        data: {
          schoolId: school.id,
          teacherMembershipId: membership.id,
          teacherAssignmentId: assignment.id,
          type: input.type,
          title,
          content,
          teacherGuide: input.teacherGuide,
          dueAt,
        },
      });
      await transaction.auditEvent.create({
        data: {
          actorAuthId: user.id,
          actorEmail: user.email,
          action: `school.teacher.${input.type.toLowerCase()}_draft.created`,
          entityType: "teacher_classwork",
          entityId: classwork.id,
          details: {
            schoolId: school.id,
            teacherAssignmentId: assignment.id,
            type: input.type,
          },
        },
      });
      return classwork;
    });
  }

  async shareClasswork(
    schoolSlug: string,
    assignmentId: string,
    classworkId: string,
    user: AuthenticatedUser,
  ) {
    const { school, membership } = await this.authorizeTeacher(schoolSlug, user);
    const assignment = await this.findTeacherAssignment(
      school.id,
      membership.id,
      assignmentId,
    );
    const classwork = await this.prisma.teacherClasswork.findFirst({
      where: {
        id: classworkId,
        schoolId: school.id,
        teacherMembershipId: membership.id,
        teacherAssignmentId: assignment.id,
      },
      select: { id: true, status: true, sharedAt: true },
    });
    if (!classwork) {
      throw new NotFoundException("Lesson or task not found.");
    }
    if (classwork.status === TeacherClassworkStatus.SHARED) {
      return classwork;
    }

    return this.prisma.$transaction(async (transaction) => {
      const sharedAt = new Date();
      const result = await transaction.teacherClasswork.updateMany({
        where: {
          id: classwork.id,
          schoolId: school.id,
          teacherMembershipId: membership.id,
          teacherAssignmentId: assignment.id,
          status: TeacherClassworkStatus.DRAFT,
        },
        data: { status: TeacherClassworkStatus.SHARED, sharedAt },
      });
      if (result.count !== 1) {
        throw new ConflictException("This lesson or task has already changed.");
      }
      await transaction.auditEvent.create({
        data: {
          actorAuthId: user.id,
          actorEmail: user.email,
          action: "school.teacher.classwork.shared",
          entityType: "teacher_classwork",
          entityId: classwork.id,
          details: {
            schoolId: school.id,
            teacherAssignmentId: assignment.id,
          },
        },
      });
      return {
        id: classwork.id,
        status: TeacherClassworkStatus.SHARED,
        sharedAt,
      };
    });
  }

  async authorizeTeacher(
    schoolSlug: string,
    user: AuthenticatedUser,
    allowReadOnlyGrant = false,
  ) {
    if (!user.emailConfirmedAt) {
      throw new ForbiddenException(
        "Verify your email address before opening a teacher workspace.",
      );
    }

    const school = await this.prisma.school.findUnique({
      where: { slug: schoolSlug },
      select: { id: true, name: true, slug: true, status: true, organisationId: true },
    });
    if (!school || school.status === SchoolStatus.SUSPENDED) {
      throw new NotFoundException("School workspace not found.");
    }
    if (school.status !== SchoolStatus.ACTIVE) {
      throw new ForbiddenException(
        "The teacher workspace will be available when the school is active.",
      );
    }

    const membership = await this.prisma.schoolMembership.findFirst({
      where: {
        schoolId: school.id,
        authUserId: user.id,
        status: SchoolMembershipStatus.ACTIVE,
        roleAssignments: {
          some: {
            role: {
              code: "TEACHER",
              permissions: { some: { permission: { code: "teaching.workspace.access" } } },
            },
          },
        },
      },
      select: { id: true, email: true },
    });
    if (membership) {
      return { school, membership, accessMode: "HOME" as const };
    }

    const placement = await this.prisma.teacherPlacement.findFirst({
      where: {
        schoolId: school.id, cancelledAt: null, status: "APPROVED", startsAt: { lte: new Date() }, OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }],
        assignment: { status: TeacherAssignmentStatus.ACTIVE, teacher: {
          authUserId: user.id, status: SchoolMembershipStatus.ACTIVE, role: "TEACHER",
          school: { organisationId: school.organisationId, status: SchoolStatus.ACTIVE },
        } },
      },
      select: { assignment: { select: { teacher: { select: { id: true, email: true } } } } },
    });
    if (placement?.assignment) return { school, membership: placement.assignment.teacher, accessMode: "HOME" as const };

    if (allowReadOnlyGrant) {
      const grant = await this.prisma.teacherSchoolAccessGrant.findFirst({
        where: {
          targetSchoolId: school.id,
          revokedAt: null,
          expiresAt: { gt: new Date() },
          teacherMembership: {
            authUserId: user.id,
            status: SchoolMembershipStatus.ACTIVE,
            role: "TEACHER",
            school: {
              organisationId: school.organisationId,
              status: SchoolStatus.ACTIVE,
              organisation: {
                memberships: {
                  none: {
                    authUserId: user.id,
                    status: "SUSPENDED",
                  },
                },
              },
            },
            roleAssignments: {
              some: {
                role: {
                  code: "TEACHER",
                  permissions: {
                    some: { permission: { code: "teaching.workspace.access" } },
                  },
                },
              },
            },
          },
        },
        select: {
          id: true,
          expiresAt: true,
          teacherMembership: { select: { id: true, email: true } },
          campuses: { select: { campus: { select: { id: true, name: true } } } },
          classArms: {
            select: {
              classArm: {
                select: {
                  id: true,
                  name: true,
                  grade: { select: { name: true } },
                  campus: { select: { name: true } },
                  academicYear: { select: { name: true } },
                },
              },
            },
          },
          includeClassRosters: true,
        },
      });
      if (grant) {
        return {
          school,
          membership: grant.teacherMembership,
          accessMode: "READ_ONLY" as const,
          grant,
        };
      }
    }

    throw new ForbiddenException(
      "An active teacher membership or approved read-only school access grant is required.",
    );
  }

  async findTeacherAssignment(
    schoolId: string,
    teacherMembershipId: string,
    assignmentId: string,
  ) {
    const assignment = await this.prisma.teacherAssignment.findFirst({
      where: {
        id: assignmentId,
        schoolId,
        teacherMembershipId,
        status: TeacherAssignmentStatus.ACTIVE,
        subjectOffering: { schoolId },
        OR: [{ placementId: null }, { placement: { cancelledAt: null, startsAt: { lte: new Date() }, status: "APPROVED", OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }] } }],
      },
      select: {
        id: true,
        subjectOffering: {
          select: {
            subject: { select: { id: true, name: true, code: true } },
            term: {
              select: {
                id: true,
                name: true,
                startsOn: true,
                endsOn: true,
                academicYear: { select: { id: true, name: true } },
              },
            },
            classArm: {
              select: {
                id: true,
                name: true,
                grade: { select: { name: true } },
                campus: { select: { name: true } },
                academicYear: { select: { id: true, name: true } },
              },
            },
          },
        },
      },
    });
    if (!assignment) {
      throw new NotFoundException("Assigned class was not found.");
    }
    return assignment;
  }
}
