import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { randomBytes, randomUUID } from "node:crypto";
import { ConfigService } from "@nestjs/config";
import { isEmail, isUUID } from "class-validator";
import {
  InvitationStatus,
  EnrollmentStatus,
  Prisma,
  SchoolMembershipRole,
  SchoolMembershipStatus,
  SchoolStatus,
  TeacherAssignmentStatus,
} from "@prisma/client";
import type { AuthenticatedUser } from "../../auth/authenticated-user";
import { SupabaseAuthService } from "../../auth/supabase-auth.service";
import { upsertProfileForAuthUser } from "../../database/profile-identity";
import { PrismaService } from "../../database/prisma.service";
import { publishStudentFamilyUpdate } from "./student-family-updates";
import { authorizeSchoolAdmin } from "../schools/authorize-school-admin";
import type {
  AssignTeacherDto,
  CreateStudentDto,
  InviteTeacherDto,
  LinkGuardianDto,
  RevokeGuardianRelationshipDto,
  TransferStudentDto,
  InviteGuardianDto,
  ImportPeopleDto,
} from "./school-people.dto";

@Injectable()
export class SchoolPeopleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: SupabaseAuthService,
    private readonly config: ConfigService,
  ) {}

  async listPeople(schoolSlug: string, user: AuthenticatedUser) {
    const school = await authorizeSchoolAdmin(this.prisma, schoolSlug, user);
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.invitation.updateMany({
        where: { status: InvitationStatus.SENT, expiresAt: { lte: now }, schoolMembership: { schoolId: school.id } },
        data: { status: InvitationStatus.EXPIRED },
      }),
      this.prisma.schoolMembership.updateMany({
        where: {
          schoolId: school.id,
          status: SchoolMembershipStatus.INVITED,
          invitations: {
            some: { status: InvitationStatus.EXPIRED },
            none: { status: InvitationStatus.SENT, expiresAt: { gt: now } },
          },
        },
        data: { status: SchoolMembershipStatus.INVITE_FAILED },
      }),
    ]);
    const [teachers, students, classArms, subjectOfferings, teacherAssignments, guardians] =
      await Promise.all([
        this.prisma.schoolMembership.findMany({
          where: { schoolId: school.id, role: SchoolMembershipRole.TEACHER },
          orderBy: { email: "asc" },
          select: {
            id: true,
            email: true,
            status: true,
            createdAt: true,
            invitations: { orderBy: { createdAt: "desc" }, take: 1, select: { id: true, status: true, expiresAt: true } },
          },
        }),
        this.prisma.student.findMany({
          where: { schoolId: school.id },
          orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
          include: {
            discipline: { where: { kind: "SUSPENSION", reinstatedAt: null }, select: { id: true, suspendedAt: true, reason: true, notice: true } },
            loginMembership: {
              select: { status: true, needsPasswordChange: true },
            },
            enrollments: {
              orderBy: [{ academicYear: { startsOn: "desc" } }, { startsAt: "desc" }],
              include: {
                academicYear: { select: { id: true, name: true } },
                classArm: {
                  select: {
                    id: true,
                    name: true,
                    grade: { select: { name: true } },
                    campus: { select: { name: true } },
                  },
                },
              },
            },
          },
        }),
        this.prisma.classArm.findMany({
          where: { schoolId: school.id },
          orderBy: [
            { academicYear: { startsOn: "desc" } },
            { grade: { displayOrder: "asc" } },
            { name: "asc" },
          ],
          select: {
            id: true,
            name: true,
            academicYear: { select: { id: true, name: true } },
            campus: { select: { name: true } },
            grade: { select: { name: true } },
          },
        }),
        this.prisma.subjectOffering.findMany({
          where: { schoolId: school.id },
          orderBy: [{ subject: { name: "asc" } }, { classArm: { name: "asc" } }],
          select: {
            id: true,
            subject: { select: { name: true } },
            term: {
              select: { name: true, academicYear: { select: { name: true } } },
            },
            classArm: {
              select: {
                name: true,
                grade: { select: { name: true } },
                campus: { select: { name: true } },
              },
            },
          },
        }),
        this.prisma.teacherAssignment.findMany({
          where: { schoolId: school.id, status: TeacherAssignmentStatus.ACTIVE },
          orderBy: { createdAt: "desc" },
          include: {
            teacher: { select: { id: true, email: true, status: true } },
            subjectOffering: {
              select: {
                subject: { select: { name: true } },
                term: {
                  select: { name: true, academicYear: { select: { name: true } } },
                },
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
        }),
        this.prisma.schoolMembership.findMany({
          where: { schoolId: school.id, role: SchoolMembershipRole.PARENT },
          orderBy: { email: "asc" },
          select: {
            id: true,
            email: true,
            status: true,
            guardianRelationships: {
              where: { schoolId: school.id },
              select: {
                id: true,
                status: true,
                relationship: true,
                revokedAt: true,
                student: { select: { firstName: true, lastName: true } },
              },
            },
            invitations: { orderBy: { createdAt: "desc" }, take: 1, select: { id: true, status: true, expiresAt: true } },
          },
        }),
      ]);

    return {
      school: { id: school.id, name: school.name, slug: school.slug, status: school.status },
      teachers,
      students,
      classArms,
      subjectOfferings,
      teacherAssignments,
      guardians,
    };
  }

  async inviteTeacher(
    schoolSlug: string,
    actor: AuthenticatedUser,
    input: InviteTeacherDto,
  ) {
    const school = await authorizeSchoolAdmin(this.prisma, schoolSlug, actor);
    const email = input.email.trim().toLowerCase();
    const profile = await this.prisma.profile.findUnique({
      where: { email },
      select: { id: true, authUserId: true },
    });
    const otherHomeMembership = await this.prisma.schoolMembership.findFirst({
      where: {
        schoolId: { not: school.id },
        role: SchoolMembershipRole.TEACHER,
        status: { not: SchoolMembershipStatus.SUSPENDED },
        OR: [
          { email: { equals: email, mode: "insensitive" } },
          ...(profile ? [{ authUserId: profile.authUserId }] : []),
        ],
      },
      select: { id: true },
    });
    if (otherHomeMembership) {
      throw new ConflictException(
        "This teacher already has an active home-school membership. End it before moving them.",
      );
    }

    const existing = await this.prisma.schoolMembership.findUnique({
      where: {
        schoolId_email_role: {
          schoolId: school.id,
          email,
          role: SchoolMembershipRole.TEACHER,
        },
      },
      select: { id: true, status: true, authUserId: true },
    });

    if (existing) {
      if (existing.status === SchoolMembershipStatus.SUSPENDED) {
        await this.prisma.$transaction(async (transaction) => {
          await transaction.schoolMembership.update({
            where: { id: existing.id },
            data: {
              status: SchoolMembershipStatus.INVITE_PENDING,
              ...(profile
                ? { authUserId: profile.authUserId, profileId: profile.id }
                : {}),
            },
          });
          await this.audit(
            transaction,
            actor,
            school.id,
            "school.teacher.membership.reactivated",
            "school_membership",
            existing.id,
            { email },
          );
        });
        if (existing.authUserId || profile) {
          return { email, status: SchoolMembershipStatus.INVITE_PENDING, requiresSignIn: true };
        }
        await this.sendTeacherInvite(school.id, school.slug, existing.id, actor);
        return { email, status: SchoolMembershipStatus.INVITED };
      }
      if (
        existing.status !== SchoolMembershipStatus.INVITE_PENDING &&
        existing.status !== SchoolMembershipStatus.INVITE_FAILED
      ) {
        throw new ConflictException(
          "A teacher membership or invitation already exists for this email.",
        );
      }
      if (existing.authUserId) {
        return { email, status: existing.status, requiresSignIn: true };
      }
      await this.sendTeacherInvite(school.id, school.slug, existing.id, actor);
      return { email, status: SchoolMembershipStatus.INVITED };
    }

    let membershipId: string;
    try {
      const membership = await this.prisma.$transaction(async (transaction) => {
        const created = await transaction.schoolMembership.create({
          data: {
            schoolId: school.id,
            ...(profile
              ? { authUserId: profile.authUserId, profileId: profile.id }
              : {}),
            email,
            role: SchoolMembershipRole.TEACHER,
            status: SchoolMembershipStatus.INVITE_PENDING,
            roleAssignments: { create: { role: { connect: { code: "TEACHER" } } } },
            teacherProfile: { create: { schoolId: school.id } },
          },
          select: { id: true },
        });
        await this.audit(
          transaction,
          actor,
          school.id,
          "school.teacher.invitation_requested",
          "school_membership",
          created.id,
          { email },
        );
        return created;
      });
      membershipId = membership.id;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new ConflictException(
          "A teacher membership or invitation already exists for this email.",
        );
      }
      throw error;
    }

    if (profile) {
      return { email, status: SchoolMembershipStatus.INVITE_PENDING, requiresSignIn: true };
    }
    await this.sendTeacherInvite(school.id, school.slug, membershipId, actor);
    return { email, status: SchoolMembershipStatus.INVITED };
  }

  async endTeacherAccess(
    schoolSlug: string,
    actor: AuthenticatedUser,
    membershipId: string,
  ) {
    const school = await authorizeSchoolAdmin(this.prisma, schoolSlug, actor);
    const membership = await this.prisma.schoolMembership.findFirst({
      where: { id: membershipId, schoolId: school.id, role: SchoolMembershipRole.TEACHER },
      select: { id: true, email: true, status: true },
    });
    if (!membership) throw new NotFoundException("Teacher membership not found.");
    if (membership.status === SchoolMembershipStatus.SUSPENDED) {
      throw new ConflictException("This teacher membership has already ended.");
    }
    if (membership.status === SchoolMembershipStatus.INVITE_SENDING) {
      throw new ConflictException("Wait for the invitation to finish before ending teacher access.");
    }

    const endedAt = new Date();
    const revokedGrants = await this.prisma.$transaction(async (transaction) => {
      const updated = await transaction.schoolMembership.updateMany({
        where: { id: membership.id, status: membership.status },
        data: { status: SchoolMembershipStatus.SUSPENDED },
      });
      if (updated.count !== 1) {
        throw new ConflictException("This teacher membership has already changed.");
      }
      const grants = await transaction.teacherSchoolAccessGrant.updateMany({
        where: { teacherMembershipId: membership.id, revokedAt: null },
        data: {
          revokedAt: endedAt,
          revokedByAuthId: actor.id,
          revocationReason: "HOME_MEMBERSHIP_ENDED",
        },
      });
      await transaction.invitation.updateMany({
        where: {
          schoolMembershipId: membership.id,
          status: { in: [InvitationStatus.PENDING, InvitationStatus.SENT, InvitationStatus.FAILED] },
        },
        data: { status: InvitationStatus.REVOKED },
      });
      await this.audit(
        transaction,
        actor,
        school.id,
        "school.teacher.membership.ended",
        "school_membership",
        membership.id,
        { email: membership.email, revokedGrantCount: grants.count },
      );
      return grants.count;
    });
    return { membershipId: membership.id, status: SchoolMembershipStatus.SUSPENDED, revokedGrants };
  }

  async retryTeacherInvitation(
    schoolSlug: string,
    actor: AuthenticatedUser,
    membershipId: string,
  ) {
    const school = await authorizeSchoolAdmin(this.prisma, schoolSlug, actor);
    await this.sendTeacherInvite(school.id, school.slug, membershipId, actor);
    return { membershipId, status: SchoolMembershipStatus.INVITED };
  }

  async createStudent(
    schoolSlug: string,
    actor: AuthenticatedUser,
    input: CreateStudentDto,
  ) {
    const school = await authorizeSchoolAdmin(this.prisma, schoolSlug, actor);
    const firstName = this.requiredName(input.firstName, "First name");
    const lastName = this.requiredName(input.lastName, "Last name");
    const studentNumber = input.studentNumber?.trim() || undefined;
    const classArm = await this.prisma.classArm.findFirst({
      where: { id: input.classArmId, schoolId: school.id },
      select: { id: true, academicYearId: true },
    });
    if (!classArm) {
      throw new NotFoundException("Choose a class group belonging to this school.");
    }

    try {
      return await this.prisma.$transaction(async (transaction) => {
        const student = await transaction.student.create({
          data: {
            schoolId: school.id,
            firstName,
            lastName,
            studentNumber,
            studentProfile: { create: {} },
          },
        });
        const enrollment = await transaction.studentEnrollment.create({
          data: {
            schoolId: school.id,
            studentId: student.id,
            classArmId: classArm.id,
            academicYearId: classArm.academicYearId,
          },
          include: {
            classArm: {
              select: {
                id: true,
                name: true,
                grade: { select: { name: true } },
                academicYear: { select: { id: true, name: true } },
                campus: { select: { name: true } },
              },
            },
          },
        });
        await this.audit(
          transaction,
          actor,
          school.id,
          "school.student.enrolled",
          "student",
          student.id,
          { classArmId: classArm.id, academicYearId: classArm.academicYearId },
        );
        return { ...student, enrollments: [enrollment] };
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new ConflictException("A student with this number already exists in this school.");
      }
      throw error;
    }
  }

  async transferStudent(
    schoolSlug: string,
    actor: AuthenticatedUser,
    studentId: string,
    input: TransferStudentDto,
  ) {
    const school = await authorizeSchoolAdmin(this.prisma, schoolSlug, actor);
    const reason = input.reason.trim();
    if (reason.length < 3 || reason.length > 500) {
      throw new BadRequestException("Provide a transfer reason between 3 and 500 characters.");
    }
    const targetClass = await this.prisma.classArm.findFirst({
      where: { id: input.classArmId, schoolId: school.id },
      select: {
        id: true,
        academicYearId: true,
        name: true,
        grade: { select: { name: true } },
        campus: { select: { name: true } },
        academicYear: { select: { name: true } },
      },
    });
    if (!targetClass) {
      throw new NotFoundException("Choose a destination class group belonging to this school.");
    }

    try {
      return await this.prisma.$transaction(async (transaction) => {
        const student = await transaction.student.findFirst({
          where: { id: studentId, schoolId: school.id },
          select: { id: true, firstName: true, lastName: true },
        });
        if (!student) throw new NotFoundException("Student not found in this school.");

        const current = await transaction.studentEnrollment.findFirst({
          where: {
            schoolId: school.id,
            studentId: student.id,
            academicYearId: targetClass.academicYearId,
            status: EnrollmentStatus.ACTIVE,
          },
          include: {
            classArm: {
              select: {
                id: true,
                name: true,
                grade: { select: { name: true } },
                campus: { select: { name: true } },
              },
            },
          },
        });
        if (!current) {
          throw new ConflictException(
            "The student has no active placement in the destination academic year. Transfers must stay within the current academic year.",
          );
        }
        if (current.classArmId === targetClass.id) {
          throw new ConflictException("The student is already placed in this class group.");
        }

        const endedAt = new Date();
        const ended = await transaction.studentEnrollment.updateMany({
          where: { id: current.id, status: EnrollmentStatus.ACTIVE },
          data: {
            status: EnrollmentStatus.ENDED,
            endsAt: endedAt,
            transferReason: reason,
            endedByAuthId: actor.id,
          },
        });
        if (ended.count !== 1) {
          throw new ConflictException("The student's current placement has already changed.");
        }
        const enrollment = await transaction.studentEnrollment.create({
          data: {
            schoolId: school.id,
            studentId: student.id,
            classArmId: targetClass.id,
            academicYearId: targetClass.academicYearId,
            startsAt: endedAt,
          },
          include: {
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
        });
        await publishStudentFamilyUpdate(transaction, {
          schoolId: school.id, studentId, kind: "CLASS_TRANSFER", title: "Class placement changed",
          message: `The student has moved to ${targetClass.grade.name} ${targetClass.name} at ${targetClass.campus.name}.`,
        });
        await this.audit(
          transaction,
          actor,
          school.id,
          "school.student.transferred",
          "student_enrollment",
          enrollment.id,
          {
            studentId: student.id,
            previousEnrollmentId: current.id,
            previousClassArmId: current.classArmId,
            destinationClassArmId: targetClass.id,
            academicYearId: targetClass.academicYearId,
            reason,
            effectiveAt: endedAt.toISOString(),
          },
        );
        return { student, previousEnrollmentId: current.id, enrollment };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictException("The student already has an active placement in this academic year.");
      }
      throw error;
    }
  }

  async importPeople(schoolSlug: string, actor: AuthenticatedUser, input: ImportPeopleDto) {
    const school = await authorizeSchoolAdmin(this.prisma, schoolSlug, actor);
    if (input.type === "students") {
      const rows = input.rows.map((row, index) => {
        const firstName = typeof row.firstName === "string" ? row.firstName.trim() : "";
        const lastName = typeof row.lastName === "string" ? row.lastName.trim() : "";
        const classArmId = typeof row.classArmId === "string" ? row.classArmId : "";
        const studentNumber = typeof row.studentNumber === "string" ? row.studentNumber.trim() || undefined : undefined;
        if (!firstName || firstName.length > 80 || !lastName || lastName.length > 80 || !isUUID(classArmId)) {
          throw new BadRequestException(`Student row ${index + 1} needs firstName, lastName, and a valid classArmId.`);
        }
        if (studentNumber && studentNumber.length > 40) {
          throw new BadRequestException(`Student row ${index + 1} has a studentNumber longer than 40 characters.`);
        }
        return { firstName, lastName, classArmId, studentNumber };
      });
      const classArms = await this.prisma.classArm.findMany({
        where: { schoolId: school.id, id: { in: [...new Set(rows.map((row) => row.classArmId))] } },
        select: { id: true, academicYearId: true },
      });
      const classArmById = new Map(classArms.map((arm) => [arm.id, arm]));
      if (rows.some((row) => !classArmById.has(row.classArmId))) {
        throw new BadRequestException("Every imported classArmId must belong to this school.");
      }

      try {
        const students = await this.prisma.$transaction(async (transaction) => {
          const createdStudents = [];
          for (const row of rows) {
            const classArm = classArmById.get(row.classArmId)!;
            const student = await transaction.student.create({
              data: {
                schoolId: school.id,
                firstName: row.firstName,
                lastName: row.lastName,
                studentNumber: row.studentNumber,
                studentProfile: { create: {} },
                enrollments: {
                  create: {
                    schoolId: school.id,
                    classArmId: classArm.id,
                    academicYearId: classArm.academicYearId,
                  },
                },
              },
              select: { id: true, firstName: true, lastName: true, studentNumber: true },
            });
            await this.audit(transaction, actor, school.id, "school.student.imported", "student", student.id, {
              classArmId: classArm.id,
              academicYearId: classArm.academicYearId,
            });
            createdStudents.push(student);
          }
          return createdStudents;
        });
        return { type: "students", imported: students.length, students };
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          throw new ConflictException("The import contains a duplicate student number or conflicts with an existing student.");
        }
        throw error;
      }
    }

    const emails = input.rows.map((row, index) => {
      const email = typeof row.email === "string" ? row.email.trim().toLowerCase() : "";
      if (!email || email.length > 254 || !isEmail(email)) {
        throw new BadRequestException(`Teacher row ${index + 1} needs a valid email address.`);
      }
      return email;
    });
    if (new Set(emails).size !== emails.length) throw new ConflictException("The import contains duplicate email addresses.");
    const profiles = await this.prisma.profile.findMany({
      where: { email: { in: emails } },
      select: { id: true, email: true, authUserId: true },
    });
    const profileByEmail = new Map(profiles.map((profile) => [profile.email.toLowerCase(), profile]));
    const otherHomeMemberships = await this.prisma.schoolMembership.findMany({
      where: {
        schoolId: { not: school.id },
        role: SchoolMembershipRole.TEACHER,
        status: { not: SchoolMembershipStatus.SUSPENDED },
        OR: [
          ...emails.map((email) => ({ email: { equals: email, mode: "insensitive" as const } })),
          ...(profiles.length ? [{ authUserId: { in: profiles.map((profile) => profile.authUserId) } }] : []),
        ],
      },
      select: { id: true },
    });
    if (otherHomeMemberships.length) {
      throw new ConflictException(
        "One or more teachers already have active home-school memberships. End them before importing those teachers.",
      );
    }
    const existing = await this.prisma.schoolMembership.findMany({
      where: { schoolId: school.id, role: SchoolMembershipRole.TEACHER, email: { in: emails } },
      select: { email: true },
    });
    if (existing.length) throw new ConflictException(`Teacher memberships already exist: ${existing.map((item) => item.email).join(", ")}.`);

    let memberships: { id: string; email: string; authUserId: string | null }[];
    try {
      memberships = await this.prisma.$transaction(async (transaction) => {
        const created = [];
        for (const email of emails) {
          const membership = await transaction.schoolMembership.create({
            data: {
              schoolId: school.id,
              ...(profileByEmail.has(email)
                ? {
                    authUserId: profileByEmail.get(email)!.authUserId,
                    profileId: profileByEmail.get(email)!.id,
                  }
                : {}),
              email,
              role: SchoolMembershipRole.TEACHER,
              status: SchoolMembershipStatus.INVITE_PENDING,
              roleAssignments: { create: { role: { connect: { code: "TEACHER" } } } },
              teacherProfile: { create: { schoolId: school.id } },
            },
            select: { id: true, email: true, authUserId: true },
          });
          await this.audit(transaction, actor, school.id, "school.teacher.imported", "school_membership", membership.id, { email });
          created.push(membership);
        }
        return created;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictException("A teacher membership was added by another request during this import. Retry the full batch.");
      }
      throw error;
    }

    const results = [];
    for (const membership of memberships) {
      if (membership.authUserId) {
        results.push({
          membershipId: membership.id,
          email: membership.email,
          status: SchoolMembershipStatus.INVITE_PENDING,
          requiresSignIn: true,
        });
        continue;
      }
      try {
        await this.sendRoleInvite(school.id, school.slug, membership.id, actor, SchoolMembershipRole.TEACHER);
        results.push({ membershipId: membership.id, email: membership.email, status: SchoolMembershipStatus.INVITED });
      } catch (error) {
        results.push({ membershipId: membership.id, email: membership.email, status: SchoolMembershipStatus.INVITE_FAILED, error: error instanceof Error ? error.message : "Invitation delivery failed." });
      }
    }
    return { type: "teachers", imported: results.length, invitations: results };
  }

  async linkGuardian(
    schoolSlug: string,
    actor: AuthenticatedUser,
    studentId: string,
    input: LinkGuardianDto,
  ) {
    const school = await authorizeSchoolAdmin(this.prisma, schoolSlug, actor);
    const [student, guardianMembership] = await Promise.all([
      this.prisma.student.findFirst({ where: { id: studentId, schoolId: school.id }, select: { id: true } }),
      this.prisma.schoolMembership.findFirst({
        where: {
          id: input.guardianMembershipId,
          schoolId: school.id,
          role: SchoolMembershipRole.PARENT,
        },
        select: { id: true, status: true },
      }),
    ]);
    if (!student || !guardianMembership) {
      throw new NotFoundException("Choose a student and guardian membership from this school.");
    }
    if (guardianMembership.status === SchoolMembershipStatus.SUSPENDED) {
      throw new ConflictException("The guardian's school membership is suspended.");
    }
    const permissions = this.guardianPermissions(input.permissions);

    try {
      return await this.prisma.$transaction(async (transaction) => {
        const relationship = await transaction.guardianRelationship.create({
          data: {
            schoolId: school.id,
            guardianMembershipId: guardianMembership.id,
            studentId: student.id,
            relationship: input.relationship.trim(),
            permissions,
            status: guardianMembership.status === SchoolMembershipStatus.ACTIVE ? "ACTIVE" : "PENDING",
          },
        });
        await this.audit(
          transaction,
          actor,
          school.id,
          "school.guardian.relationship.created",
          "guardian_relationship",
          relationship.id,
          { studentId: student.id, guardianMembershipId: guardianMembership.id },
        );
        return relationship;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictException("This guardian is already linked to the student.");
      }
      throw error;
    }
  }

  async revokeGuardianRelationship(
    schoolSlug: string,
    actor: AuthenticatedUser,
    relationshipId: string,
    input: RevokeGuardianRelationshipDto,
  ) {
    const school = await authorizeSchoolAdmin(this.prisma, schoolSlug, actor);
    const relationship = await this.prisma.guardianRelationship.findFirst({
      where: {
        id: relationshipId,
        schoolId: school.id,
        status: { in: ["ACTIVE", "PENDING"] },
      },
      select: { id: true, status: true, studentId: true, guardianMembershipId: true },
    });
    if (!relationship) {
      throw new NotFoundException("Active guardian relationship not found.");
    }

    const revokedAt = new Date();
    const reason = input.reason?.trim() || "Revoked by school administrator";
    await this.prisma.$transaction(async (transaction) => {
      const updated = await transaction.guardianRelationship.updateMany({
        where: { id: relationship.id, status: relationship.status },
        data: {
          status: "REVOKED",
          revokedAt,
          revokedByAuthId: actor.id,
          revocationReason: reason,
        },
      });
      if (updated.count !== 1) {
        throw new ConflictException("This guardian relationship has already changed.");
      }
      await this.audit(
        transaction,
        actor,
        school.id,
        "school.guardian.relationship.revoked",
        "guardian_relationship",
        relationship.id,
        {
          studentId: relationship.studentId,
          guardianMembershipId: relationship.guardianMembershipId,
          previousStatus: relationship.status,
          reason,
        },
      );
    });
    return { relationshipId: relationship.id, status: "REVOKED", revokedAt };
  }

  async inviteGuardian(schoolSlug: string, actor: AuthenticatedUser, input: InviteGuardianDto) {
    const school = await authorizeSchoolAdmin(this.prisma, schoolSlug, actor);
    const email = input.email.trim().toLowerCase();
    const student = await this.prisma.student.findFirst({
      where: { id: input.studentId, schoolId: school.id },
      select: { id: true },
    });
    if (!student) throw new NotFoundException("Student record not found in this school.");
    const permissions = this.guardianPermissions(input.permissions);
    const profile = await this.prisma.profile.findUnique({
      where: { email },
      select: { id: true, authUserId: true },
    });

    let membership: {
      id: string;
      email: string;
      status: SchoolMembershipStatus;
      authUserId: string | null;
      relationshipId: string;
    };
    try {
      membership = await this.prisma.$transaction(async (transaction) => {
        let parentMembership = await transaction.schoolMembership.findFirst({
          where: {
            schoolId: school.id,
            role: SchoolMembershipRole.PARENT,
            email: { equals: email, mode: "insensitive" },
          },
          select: { id: true, email: true, status: true, authUserId: true },
        });
        if (parentMembership?.status === SchoolMembershipStatus.SUSPENDED) {
          throw new ConflictException(
            "This guardian's school access is suspended. Review the existing membership before re-inviting them.",
          );
        }
        if (!parentMembership) {
          parentMembership = await transaction.schoolMembership.create({
            data: {
              schoolId: school.id,
              email,
              ...(profile ? { authUserId: profile.authUserId, profileId: profile.id } : {}),
              role: SchoolMembershipRole.PARENT,
              status: SchoolMembershipStatus.INVITE_PENDING,
              roleAssignments: { create: { role: { connect: { code: "PARENT" } } } },
            },
            select: { id: true, email: true, status: true, authUserId: true },
          });
        }
        const relationship = await transaction.guardianRelationship.create({
          data: {
            schoolId: school.id,
            guardianMembershipId: parentMembership.id,
            studentId: student.id,
            relationship: input.relationship.trim(),
            permissions,
            status: parentMembership.status === SchoolMembershipStatus.ACTIVE ? "ACTIVE" : "PENDING",
          },
          select: { id: true },
        });
        await this.audit(
          transaction,
          actor,
          school.id,
          parentMembership.status === SchoolMembershipStatus.ACTIVE
            ? "school.guardian.relationship.created"
            : "school.guardian.invitation_requested",
          "school_membership",
          parentMembership.id,
          { email, studentId: student.id, relationshipId: relationship.id },
        );
        return { ...parentMembership, relationshipId: relationship.id };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictException("This guardian is already linked to the student or a concurrent invitation was created.");
      }
      throw error;
    }

    if (membership.status === SchoolMembershipStatus.ACTIVE) {
      return {
        membershipId: membership.id,
        relationshipId: membership.relationshipId,
        email,
        status: SchoolMembershipStatus.ACTIVE,
      };
    }
    if (membership.authUserId) {
      return {
        membershipId: membership.id,
        relationshipId: membership.relationshipId,
        email,
        status: membership.status,
        requiresSignIn: true,
      };
    }
    if (
      membership.status === SchoolMembershipStatus.INVITE_PENDING ||
      membership.status === SchoolMembershipStatus.INVITE_FAILED
    ) {
      await this.sendRoleInvite(school.id, school.slug, membership.id, actor, SchoolMembershipRole.PARENT);
      return {
        membershipId: membership.id,
        relationshipId: membership.relationshipId,
        email,
        status: SchoolMembershipStatus.INVITED,
      };
    }
    return {
      membershipId: membership.id,
      relationshipId: membership.relationshipId,
      email,
      status: membership.status,
    };
  }

  async retryGuardianInvitation(schoolSlug: string, actor: AuthenticatedUser, membershipId: string) {
    const school = await authorizeSchoolAdmin(this.prisma, schoolSlug, actor);
    await this.sendRoleInvite(school.id, school.slug, membershipId, actor, SchoolMembershipRole.PARENT);
    return { membershipId, status: SchoolMembershipStatus.INVITED };
  }

  async revokeInvitation(schoolSlug: string, actor: AuthenticatedUser, invitationId: string) {
    const school = await authorizeSchoolAdmin(this.prisma, schoolSlug, actor);
    const invitation = await this.prisma.invitation.findFirst({
      where: { id: invitationId, schoolMembership: { schoolId: school.id } },
      select: { id: true, status: true, schoolMembershipId: true, schoolMembership: { select: { status: true } } },
    });
    if (!invitation || !invitation.schoolMembershipId) throw new NotFoundException("Invitation not found.");
    if (
      invitation.status === InvitationStatus.ACCEPTED ||
      invitation.status === InvitationStatus.REVOKED ||
      invitation.status === InvitationStatus.EXPIRED
    ) {
      throw new ConflictException("This invitation can no longer be revoked.");
    }
    if (invitation.status === InvitationStatus.SENDING) {
      throw new ConflictException("This invitation is still being sent. Try revoking it again shortly.");
    }
    if (invitation.schoolMembership?.status === SchoolMembershipStatus.ACTIVE) {
      throw new ConflictException("The account is already active; suspend its school membership to remove access.");
    }
    await this.prisma.$transaction([
      this.prisma.invitation.update({ where: { id: invitation.id }, data: { status: InvitationStatus.REVOKED } }),
      this.prisma.schoolMembership.updateMany({
        where: { id: invitation.schoolMembershipId, status: { in: [SchoolMembershipStatus.INVITED, SchoolMembershipStatus.INVITE_PENDING] } },
        data: { status: SchoolMembershipStatus.INVITE_FAILED },
      }),
      this.prisma.auditEvent.create({
        data: {
          actorAuthId: actor.id,
          actorEmail: actor.email,
          action: "school.invitation.revoked",
          entityType: "invitation",
          entityId: invitation.id,
          details: { schoolId: school.id },
        },
      }),
    ]);
    return { invitationId, status: InvitationStatus.REVOKED };
  }

  async issueStudentCredentials(
    schoolSlug: string,
    actor: AuthenticatedUser,
    studentId: string,
  ) {
    const school = await authorizeSchoolAdmin(this.prisma, schoolSlug, actor);
    if (school.status !== SchoolStatus.ACTIVE) {
      throw new ForbiddenException(
        "Student sign-in can be issued when the school is active.",
      );
    }

    const student = await this.prisma.student.findFirst({
      where: { id: studentId, schoolId: school.id },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        loginId: true,
        loginMembership: {
          select: {
            id: true,
            email: true,
            authUserId: true,
            status: true,
          },
        },
      },
    });
    if (!student) {
      throw new NotFoundException("Student record not found.");
    }

    const membershipLoginId = student.loginMembership?.email.match(
      /^student\.(.+)@students\.smartschools\.invalid$/i,
    )?.[1]?.toUpperCase();
    const loginId =
      student.loginId ??
      membershipLoginId ??
      `STU-${randomUUID().toUpperCase()}`;
    const email = student.loginMembership?.email ?? this.studentAuthEmail(loginId);
    let membership = student.loginMembership;

    if (membership && email !== this.studentAuthEmail(loginId)) {
      throw new ConflictException("The student sign-in identity needs administrator support.");
    }

    if (!student.loginId || !membership) {
      try {
        membership = await this.prisma.$transaction(async (transaction) => {
          if (!student.loginId) {
            await transaction.student.update({
              where: { id: student.id },
              data: { loginId },
            });
          }
          const created = membership
            ? membership
            : await transaction.schoolMembership.create({
                data: {
                  schoolId: school.id,
                  studentId: student.id,
                  email,
                  role: SchoolMembershipRole.STUDENT,
                  status: SchoolMembershipStatus.INVITE_PENDING,
                  roleAssignments: { create: { role: { connect: { code: "STUDENT" } } } },
                },
                select: {
                  id: true,
                  email: true,
                  authUserId: true,
                  status: true,
                },
              });
          if (created.authUserId) {
            const profile = await upsertProfileForAuthUser(
              transaction,
              created.authUserId,
              created.email,
            );
            await transaction.schoolMembership.update({
              where: { id: created.id },
              data: { profileId: profile.id },
            });
            await transaction.studentProfile.updateMany({
              where: { studentId: student.id },
              data: { profileId: profile.id },
            });
          }
          await this.audit(
            transaction,
            actor,
            school.id,
            "school.student.credentials_requested",
            "student",
            student.id,
            { loginId },
          );
          return created;
        });
      } catch (error) {
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === "P2002"
        ) {
          throw new ConflictException(
            "A student sign-in already exists or is being created. Refresh the student list.",
          );
        }
        throw error;
      }
    }

    if (!membership) {
      throw new ConflictException("The student sign-in could not be prepared.");
    }

    const membershipId = membership.id;
    const temporaryPassword = randomBytes(18).toString("base64url");
    if (membership.authUserId) {
      if (membership.status !== SchoolMembershipStatus.ACTIVE) {
        throw new ForbiddenException("This student account is not active.");
      }
      await this.prisma.$transaction(async (transaction) => {
        await transaction.schoolMembership.update({
          where: { id: membershipId },
          data: { needsPasswordChange: true },
        });
        await this.audit(
          transaction,
          actor,
          school.id,
          "school.student.password_reset_requested",
          "student",
          student.id,
          { loginId },
        );
      });
      await this.auth.updateUserPassword(membership.authUserId, temporaryPassword);
      return {
        student: { id: student.id, firstName: student.firstName, lastName: student.lastName },
        loginId,
        temporaryPassword,
      };
    }

    const claim = await this.prisma.schoolMembership.updateMany({
      where: {
        id: membership.id,
        status: {
          in: [
            SchoolMembershipStatus.INVITE_PENDING,
            SchoolMembershipStatus.INVITE_FAILED,
          ],
        },
      },
      data: { status: SchoolMembershipStatus.INVITE_SENDING },
    });
    if (claim.count !== 1) {
      throw new ConflictException("This student sign-in is already being created.");
    }

    try {
      const authUser = await this.auth.createUserWithPassword(
        membership.email,
        temporaryPassword,
      );
      try {
        await this.prisma.$transaction(async (transaction) => {
          const profile = await upsertProfileForAuthUser(
            transaction,
            authUser.id,
            membership.email,
          );
          await transaction.schoolMembership.update({
            where: { id: membershipId },
            data: {
              authUserId: authUser.id,
              profileId: profile.id,
              status: SchoolMembershipStatus.ACTIVE,
              needsPasswordChange: true,
            },
          });
          await transaction.studentProfile.updateMany({
            where: { studentId: student.id },
            data: { profileId: profile.id },
          });
          await this.audit(
            transaction,
            actor,
            school.id,
            "school.student.credentials_issued",
            "student",
            student.id,
            { loginId },
          );
        });
      } catch (persistError) {
        await this.auth.deleteUser(authUser.id);
        throw persistError;
      }
    } catch (provisionError) {
      await this.prisma.$transaction([
        this.prisma.schoolMembership.update({
          where: { id: membership.id },
          data: { status: SchoolMembershipStatus.INVITE_FAILED },
        }),
        this.prisma.auditEvent.create({
          data: {
            actorAuthId: actor.id,
            actorEmail: actor.email,
            action: "school.student.credentials_failed",
            entityType: "student",
            entityId: student.id,
            details: { schoolId: school.id, loginId },
          },
        }),
      ]);
      throw provisionError;
    }

    return {
      student: { id: student.id, firstName: student.firstName, lastName: student.lastName },
      loginId,
      temporaryPassword,
    };
  }

  async assignTeacher(
    schoolSlug: string,
    actor: AuthenticatedUser,
    input: AssignTeacherDto,
  ) {
    const school = await authorizeSchoolAdmin(this.prisma, schoolSlug, actor);
    const [teacher, subjectOffering] = await Promise.all([
      this.prisma.schoolMembership.findFirst({
        where: {
          id: input.teacherMembershipId,
          schoolId: school.id,
          role: SchoolMembershipRole.TEACHER,
          status: SchoolMembershipStatus.ACTIVE,
        },
        select: { id: true },
      }),
      this.prisma.subjectOffering.findFirst({
        where: { id: input.subjectOfferingId, schoolId: school.id },
        select: { id: true },
      }),
    ]);
    if (!teacher || !subjectOffering) {
      throw new NotFoundException(
        "Choose an active teacher and a subject offering belonging to this school.",
      );
    }

    try {
      return await this.prisma.$transaction(async (transaction) => {
        const assignment = await transaction.teacherAssignment.create({
          data: {
            schoolId: school.id,
            teacherMembershipId: teacher.id,
            subjectOfferingId: subjectOffering.id,
          },
          include: {
            teacher: { select: { id: true, email: true } },
            subjectOffering: {
              select: {
                subject: { select: { name: true } },
                term: {
                  select: { name: true, academicYear: { select: { name: true } } },
                },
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
        });
        await this.audit(
          transaction,
          actor,
          school.id,
          "school.teacher.assigned",
          "teacher_assignment",
          assignment.id,
          {
            teacherMembershipId: teacher.id,
            subjectOfferingId: subjectOffering.id,
          },
        );
        return assignment;
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new ConflictException(
          "This teacher is already assigned to the selected subject offering.",
        );
      }
      throw error;
    }
  }

  async unassignTeacher(
    schoolSlug: string,
    actor: AuthenticatedUser,
    assignmentId: string,
  ) {
    const school = await authorizeSchoolAdmin(this.prisma, schoolSlug, actor);
    const assignment = await this.prisma.teacherAssignment.findFirst({
      where: { id: assignmentId, schoolId: school.id, status: TeacherAssignmentStatus.ACTIVE },
      select: { id: true, teacherMembershipId: true, subjectOfferingId: true },
    });
    if (!assignment) {
      throw new NotFoundException("Teacher assignment not found.");
    }

    await this.prisma.$transaction(async (transaction) => {
      const endedAt = new Date();
      const ended = await transaction.teacherAssignment.updateMany({
        where: { id: assignment.id, schoolId: school.id, status: TeacherAssignmentStatus.ACTIVE },
        data: {
          status: TeacherAssignmentStatus.ENDED,
          endedAt,
          endedByAuthId: actor.id,
        },
      });
      if (ended.count !== 1) {
        throw new ConflictException("This teacher assignment has already changed.");
      }
      await this.audit(
        transaction,
        actor,
        school.id,
        "school.teacher.assignment.ended",
        "teacher_assignment",
        assignment.id,
        {
          teacherMembershipId: assignment.teacherMembershipId,
          subjectOfferingId: assignment.subjectOfferingId,
        },
      );
    });

    return { assignmentId: assignment.id, status: TeacherAssignmentStatus.ENDED };
  }

  private async sendTeacherInvite(
    schoolId: string,
    schoolSlug: string,
    membershipId: string,
    actor: AuthenticatedUser,
  ) {
    return this.sendRoleInvite(schoolId, schoolSlug, membershipId, actor, SchoolMembershipRole.TEACHER);
  }

  private async sendRoleInvite(
    schoolId: string,
    schoolSlug: string,
    membershipId: string,
    actor: AuthenticatedUser,
    role: SchoolMembershipRole,
  ) {
    const membership = await this.prisma.schoolMembership.findFirst({
      where: {
        id: membershipId,
        schoolId,
        role,
      },
      select: { id: true, email: true, status: true },
    });
    if (!membership) {
      throw new NotFoundException("School membership not found.");
    }
    if (
      membership.status !== SchoolMembershipStatus.INVITE_PENDING &&
      membership.status !== SchoolMembershipStatus.INVITE_FAILED
    ) {
      throw new ConflictException(
        "This invitation is already in progress or has already been accepted.",
      );
    }

    const claimed = await this.prisma.schoolMembership.updateMany({
      where: { id: membership.id, status: membership.status },
      data: { status: SchoolMembershipStatus.INVITE_SENDING },
    });
    if (claimed.count !== 1) {
      throw new ConflictException("This invitation is already being processed.");
    }

    const invitation = await this.prisma.invitation.create({
      data: {
        schoolMembershipId: membership.id,
        email: membership.email,
        status: "SENDING",
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
      select: { id: true },
    });

    try {
      const portalOrigin = this.config.get<string>("SCHOOL_PORTAL_ORIGIN")?.trim();
      const webOrigins = this.config.get<string>("WEB_ORIGIN")?.split(",");
      const origin = (portalOrigin || webOrigins?.[0]?.trim())?.replace(/\/+$/, "");
      if (!origin) {
        throw new ServiceUnavailableException(
          "SCHOOL_PORTAL_ORIGIN or WEB_ORIGIN must be configured before teacher invitations can be sent.",
        );
      }
      const workspacePath = role === SchoolMembershipRole.TEACHER ? "teacher" : "parent";
      const redirectTo = `${origin}/s/${encodeURIComponent(schoolSlug)}/workspace/${workspacePath}`;
      const invitedUser = await this.auth.inviteUserByEmail(membership.email, redirectTo);
      await this.prisma.$transaction([
        this.prisma.schoolMembership.update({
          where: { id: membership.id },
          data: {
            authUserId: invitedUser.id,
            status: SchoolMembershipStatus.INVITED,
          },
        }),
        this.prisma.invitation.update({
          where: { id: invitation.id },
          data: { status: "SENT", providerUserId: invitedUser.id, sentAt: new Date() },
        }),
        this.prisma.auditEvent.create({
          data: {
            actorAuthId: actor.id,
            actorEmail: actor.email,
            action: role === SchoolMembershipRole.TEACHER ? "school.teacher.invited" : "school.guardian.invited",
            entityType: "school_membership",
            entityId: membership.id,
            details: { schoolId, email: membership.email },
          },
        }),
      ]);
    } catch (error) {
      await this.prisma.$transaction([
        this.prisma.schoolMembership.update({
          where: { id: membership.id },
          data: { status: SchoolMembershipStatus.INVITE_FAILED },
        }),
        this.prisma.invitation.update({
          where: { id: invitation.id },
          data: { status: "FAILED", lastError: error instanceof Error ? error.message.slice(0, 500) : "Invitation provider failed." },
        }),
        this.prisma.auditEvent.create({
          data: {
            actorAuthId: actor.id,
            actorEmail: actor.email,
            action: role === SchoolMembershipRole.TEACHER ? "school.teacher.invite_failed" : "school.guardian.invite_failed",
            entityType: "school_membership",
            entityId: membership.id,
            details: { schoolId, email: membership.email },
          },
        }),
      ]);
      throw error;
    }
  }

  private audit(
    transaction: Prisma.TransactionClient,
    actor: AuthenticatedUser,
    schoolId: string,
    action: string,
    entityType: string,
    entityId: string,
    details: Prisma.InputJsonObject,
  ) {
    return transaction.auditEvent.create({
      data: {
        actorAuthId: actor.id,
        actorEmail: actor.email,
        action,
        entityType,
        entityId,
        details: { schoolId, ...details },
      },
    });
  }

  private requiredName(value: string, field: string) {
    const name = value.trim();
    if (!name) {
      throw new BadRequestException(`${field} is required.`);
    }
    return name;
  }

  private guardianPermissions(input: Record<string, unknown>) {
    const allowedPermissions = new Set([
      "academic", "attendance", "finance", "communication", "consent", "emergencyContact", "pickup",
    ]);
    const permissions: Record<string, boolean> = {};
    for (const [key, value] of Object.entries(input)) {
      if (!allowedPermissions.has(key) || typeof value !== "boolean") {
        throw new BadRequestException("Guardian permissions must use supported keys with boolean values.");
      }
      permissions[key] = value;
    }
    if (!Object.values(permissions).some(Boolean)) {
      throw new BadRequestException("Grant at least one guardian permission.");
    }
    return permissions;
  }

  private studentAuthEmail(loginId: string) {
    return `student.${loginId.toLowerCase()}@students.smartschools.invalid`;
  }
}
