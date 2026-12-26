import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import {
  EnrollmentStatus,
  OrganisationMembershipRole,
  OrganisationMembershipStatus,
  Prisma,
  SchoolApplicationStatus,
  SchoolMembershipRole,
  SchoolMembershipStatus,
  SchoolStatus,
} from "@prisma/client";
import { randomBytes } from "node:crypto";
import type { AuthenticatedUser } from "../../auth/authenticated-user";
import { SupabaseAuthService } from "../../auth/supabase-auth.service";
import { upsertProfileForAuthUser } from "../../database/profile-identity";
import { PrismaService } from "../../database/prisma.service";
import type {
  CreateOrganisationSchoolApplicationDto,
  CreateSchoolApplicationDto,
  CreateTeacherSchoolAccessGrantDto,
  UpdatePlatformSchoolIdentityDto,
} from "./school-application.dto";

@Injectable()
export class SchoolApplicationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: SupabaseAuthService,
    private readonly config: ConfigService,
  ) {}

  async saveDraft(user: AuthenticatedUser, input: import("./school-application.dto").SaveSchoolApplicationDraftDto) {
    if (!user.email || !user.emailConfirmedAt) {
      throw new ForbiddenException("Verify your email address before saving a school application.");
    }

    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    const officialDomain = this.normalizeDomain(input.officialDomain);
    if (input.officialDomain?.trim() && !officialDomain) {
      throw new BadRequestException("Enter a valid official school or organisation domain.");
    }

    const existing = await this.prisma.schoolApplication.findFirst({
      where: { applicantAuthId: user.id, status: SchoolApplicationStatus.DRAFT },
      orderBy: { updatedAt: "desc" },
      select: { id: true, supersedesApplicationId: true },
    });

    const data = {
      organisationName: input.organisationName?.trim(),
      schoolName: input.schoolName?.trim(),
      firstCampusName: input.firstCampusName?.trim(),
      schoolAddress: input.schoolAddress?.trim(),
      location: input.location?.trim(),
      schoolType: input.schoolType,
      ownershipType: input.ownershipType,
      registrationNumber: input.registrationNumber?.trim() || null,
      officialDomain,
      contactName: input.contactName?.trim(),
      contactPhone: input.contactPhone?.trim(),
      contactEmail: user.email,
      administratorEmail: input.administratorEmail?.trim().toLowerCase() || user.email.toLowerCase(),
      expiresAt,
    };

    let application;
    if (existing) {
      application = await this.prisma.schoolApplication.update({
        where: { id: existing.id },
        data,
        select: {
          id: true,
          organisationName: true,
          schoolName: true,
          firstCampusName: true,
          schoolAddress: true,
          location: true,
          schoolType: true,
          ownershipType: true,
          registrationNumber: true,
          officialDomain: true,
          contactName: true,
          contactPhone: true,
          contactEmail: true,
          administratorEmail: true,
          status: true,
          rejectionReason: true,
          expiresAt: true,
          createdAt: true,
          updatedAt: true,
        },
      });
    } else {
      application = await this.prisma.schoolApplication.create({
        data: {
          organisationName: data.organisationName || "",
          schoolName: data.schoolName || "",
          firstCampusName: data.firstCampusName || "",
          schoolAddress: data.schoolAddress || "",
          location: data.location || "",
          schoolType: data.schoolType || "",
          ownershipType: data.ownershipType || "",
          registrationNumber: data.registrationNumber,
          officialDomain: data.officialDomain,
          contactName: data.contactName || "",
          contactPhone: data.contactPhone || "",
          contactEmail: data.contactEmail,
          administratorEmail: data.administratorEmail,
          applicantAuthId: user.id,
          status: SchoolApplicationStatus.DRAFT,
          expiresAt,
        },
        select: {
          id: true,
          organisationName: true,
          schoolName: true,
          firstCampusName: true,
          schoolAddress: true,
          location: true,
          schoolType: true,
          ownershipType: true,
          registrationNumber: true,
          officialDomain: true,
          contactName: true,
          contactPhone: true,
          contactEmail: true,
          administratorEmail: true,
          status: true,
          rejectionReason: true,
          expiresAt: true,
          createdAt: true,
          updatedAt: true,
        },
      });
    }

    return application;
  }

  async submitDraftApplication(
    user: AuthenticatedUser,
    draftId: string,
    input: CreateSchoolApplicationDto,
  ) {
    const draft = await this.prisma.schoolApplication.findFirst({
      where: { id: draftId, applicantAuthId: user.id, status: SchoolApplicationStatus.DRAFT },
      select: { id: true, supersedesApplicationId: true },
    });
    if (!draft) {
      throw new NotFoundException("Saved school application draft not found.");
    }

    const application = await this.submitApplication(user, input, draft.supersedesApplicationId ?? undefined);
    await this.prisma.schoolApplication.delete({ where: { id: draft.id } });
    return application;
  }

  async reviseApplication(user: AuthenticatedUser, applicationId: string) {
    try {
      return await this.prisma.$transaction(async (transaction) => {
        const original = await transaction.schoolApplication.findFirst({
          where: { id: applicationId, applicantAuthId: user.id, status: SchoolApplicationStatus.REJECTED },
        });
        if (!original) throw new NotFoundException("Rejected school application not found.");

        const latest = await transaction.schoolApplication.findFirst({
          where: { applicantAuthId: user.id },
          orderBy: { createdAt: "desc" },
        });
        if (latest?.status === SchoolApplicationStatus.DRAFT) return latest;
        if (latest?.id !== original.id) {
          throw new ConflictException("A newer application already exists.");
        }

        const draft = await transaction.schoolApplication.create({
          data: {
            applicantAuthId: user.id,
            organisationName: original.organisationName,
            schoolName: original.schoolName,
            firstCampusName: original.firstCampusName,
            schoolAddress: original.schoolAddress,
            location: original.location,
            schoolType: original.schoolType,
            ownershipType: original.ownershipType,
            registrationNumber: original.registrationNumber,
            officialDomain: original.officialDomain,
            contactName: original.contactName,
            contactPhone: original.contactPhone,
            contactEmail: original.contactEmail,
            administratorEmail: original.administratorEmail,
            rejectionReason: original.rejectionReason,
            supersedesApplicationId: original.id,
            status: SchoolApplicationStatus.DRAFT,
            expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
          },
        });
        await transaction.auditEvent.create({
          data: {
            actorAuthId: user.id,
            actorEmail: user.email,
            action: "school.application.revision_started",
            entityType: "school_application",
            entityId: draft.id,
            details: { originalApplicationId: original.id },
          },
        });
        return draft;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2034") {
        const draft = await this.prisma.schoolApplication.findFirst({
          where: { applicantAuthId: user.id, status: SchoolApplicationStatus.DRAFT },
          orderBy: { createdAt: "desc" },
        });
        if (draft) return draft;
        throw new ConflictException("The application changed. Please try again.");
      }
      throw error;
    }
  }

  async submitApplication(user: AuthenticatedUser, input: CreateSchoolApplicationDto, supersedesApplicationId?: string) {
    const applicantEmail = user.email;
    if (!applicantEmail || !user.emailConfirmedAt) {
      throw new ForbiddenException("Verify your email address before submitting a school application.");
    }

    const organisationName = input.organisationName.trim();
    const schoolName = input.schoolName.trim();
    const firstCampusName = input.firstCampusName.trim();
    const schoolAddress = input.schoolAddress.trim();
    const location = input.location.trim();
    const contactName = input.contactName.trim();
    const contactPhone = input.contactPhone.trim();
    const registrationNumber = input.registrationNumber?.trim() || null;
    const officialDomain = this.normalizeDomain(input.officialDomain);
    if (input.officialDomain?.trim() && !officialDomain) {
      throw new BadRequestException("Enter a valid official school or organisation domain.");
    }
    if (!organisationName || !schoolName || !firstCampusName || !schoolAddress || !location || !contactName || !contactPhone) {
      throw new BadRequestException("Organisation, school, campus, address, location, and representative contact details are required.");
    }

    const duplicate = await this.prisma.schoolApplication.findFirst({
      where: {
        status: {
          in: [
            SchoolApplicationStatus.PENDING_REVIEW,
            SchoolApplicationStatus.APPROVED,
            SchoolApplicationStatus.PROVISIONING,
            SchoolApplicationStatus.ACTIVE,
          ],
        },
        OR: [
          { applicantAuthId: user.id, schoolName: { equals: schoolName, mode: "insensitive" } },
          { organisationName: { equals: organisationName, mode: "insensitive" } },
          ...(registrationNumber ? [{ registrationNumber: { equals: registrationNumber, mode: Prisma.QueryMode.insensitive } }] : []),
          ...(officialDomain ? [{ officialDomain: { equals: officialDomain, mode: Prisma.QueryMode.insensitive } }] : []),
        ],
      },
      select: { id: true },
    });
    if (duplicate) {
      throw new ConflictException("A current application or active school already exists for this organisation, school, registration number, or official domain.");
    }

    return this.prisma.$transaction(async (transaction) => {
      const profile = await upsertProfileForAuthUser(transaction, user.id, applicantEmail);
      const application = await transaction.schoolApplication.create({
        data: {
          organisationName,
          schoolName,
          firstCampusName,
          schoolAddress,
          location,
          schoolType: input.schoolType,
          ownershipType: input.ownershipType,
          registrationNumber,
          officialDomain,
          contactName,
          contactPhone,
          contactEmail: applicantEmail,
          administratorEmail: input.administratorEmail.trim().toLowerCase(),
          applicantAuthId: user.id,
          supersedesApplicationId,
          expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        },
        select: {
          id: true,
          organisationName: true,
          schoolName: true,
          firstCampusName: true,
          schoolAddress: true,
          location: true,
          schoolType: true,
          ownershipType: true,
          registrationNumber: true,
          officialDomain: true,
          contactName: true,
          contactPhone: true,
          contactEmail: true,
          administratorEmail: true,
          status: true,
          expiresAt: true,
          createdAt: true,
        },
      });
      await transaction.auditEvent.create({
        data: {
          actorAuthId: user.id,
          actorEmail: applicantEmail,
          action: "school.application.submitted",
          entityType: "school_application",
          entityId: application.id,
          details: { organisationName, schoolName, firstCampusName, profileId: profile.id },
        },
      });
      return application;
    });
  }

  async getApplication(userId: string, applicationId: string) {
    const application = await this.prisma.schoolApplication.findFirst({
      where: { id: applicationId, applicantAuthId: userId },
      select: {
        id: true,
        organisationName: true,
        schoolName: true,
        firstCampusName: true,
        schoolAddress: true,
        location: true,
        schoolType: true,
        ownershipType: true,
        registrationNumber: true,
        officialDomain: true,
        contactName: true,
        contactPhone: true,
        contactEmail: true,
        administratorEmail: true,
        status: true,
        rejectionReason: true,
        createdAt: true,
        school: { select: { slug: true, schoolCode: true, organisation: { select: { slug: true } } } },
      },
    });
    if (!application) {
      throw new NotFoundException("School application not found.");
    }

    return application;
  }

  async getLatestApplication(user: AuthenticatedUser) {
    const applicationSelect = {
      id: true,
      organisationName: true,
      schoolName: true,
      firstCampusName: true,
      schoolAddress: true,
      location: true,
      schoolType: true,
      ownershipType: true,
      registrationNumber: true,
      officialDomain: true,
      contactName: true,
      contactPhone: true,
      contactEmail: true,
      administratorEmail: true,
      status: true,
      rejectionReason: true,
      createdAt: true,
      school: { select: { slug: true, schoolCode: true, organisation: { select: { slug: true } } } },
    } satisfies Prisma.SchoolApplicationSelect;

    const application = await this.prisma.schoolApplication.findFirst({
      where: { applicantAuthId: user.id },
      orderBy: { createdAt: "desc" },
      select: applicationSelect,
    });
    if (application || !user.email || !user.emailConfirmedAt) return application;

    const verifiedEmail = user.email.trim().toLowerCase();
    const recoverable = await this.prisma.schoolApplication.findFirst({
      where: {
        contactEmail: { equals: verifiedEmail, mode: "insensitive" },
        status: {
          in: [SchoolApplicationStatus.DRAFT, SchoolApplicationStatus.PENDING_REVIEW],
        },
      },
      orderBy: { updatedAt: "desc" },
      select: { id: true, applicantAuthId: true },
    });
    if (!recoverable) return null;
    if (recoverable.applicantAuthId === user.id) {
      return this.prisma.schoolApplication.findUnique({
        where: { id: recoverable.id },
        select: applicationSelect,
      });
    }

    await this.prisma.$transaction(async (transaction) => {
      await upsertProfileForAuthUser(transaction, user.id, verifiedEmail);
      const claimed = await transaction.schoolApplication.updateMany({
        where: {
          id: recoverable.id,
          applicantAuthId: recoverable.applicantAuthId,
          contactEmail: { equals: verifiedEmail, mode: "insensitive" },
          status: {
            in: [SchoolApplicationStatus.DRAFT, SchoolApplicationStatus.PENDING_REVIEW],
          },
        },
        data: { applicantAuthId: user.id },
      });
      if (claimed.count === 0) {
        const alreadyRecovered = await transaction.schoolApplication.findFirst({
          where: { id: recoverable.id, applicantAuthId: user.id },
          select: { id: true },
        });
        if (!alreadyRecovered) {
          throw new ConflictException("Your application changed while your account was being restored. Reload and try again.");
        }
        return;
      }

      await transaction.auditEvent.create({
        data: {
          actorAuthId: user.id,
          actorEmail: verifiedEmail,
          action: "school.application.account_recovered",
          entityType: "school_application",
          entityId: recoverable.id,
          details: { previousApplicantAuthId: recoverable.applicantAuthId },
        },
      });
    });

    return this.prisma.schoolApplication.findUnique({
      where: { id: recoverable.id },
      select: applicationSelect,
    });
  }

  async listOrganisationSchools(organisationSlug: string, user: AuthenticatedUser) {
    const organisation = await this.findOrganisation(organisationSlug, user);
    const membership = await this.prisma.organisationMembership.findFirst({
      where: {
        organisationId: organisation.id,
        authUserId: user.id,
        status: OrganisationMembershipStatus.ACTIVE,
        roleAssignments: {
          some: {
            role: {
              code: "ORGANISATION_ADMIN",
              permissions: { some: { permission: { code: "organisation.read" } } },
            },
          },
        },
      },
      select: {
        roleAssignments: {
          select: {
            role: {
              select: {
                permissions: { select: { permission: { select: { code: true } } } },
              },
            },
          },
        },
      },
    });
    const organisationPermissions = new Set(
      membership?.roleAssignments.flatMap((assignment) =>
        assignment.role.permissions.map(({ permission }) => permission.code),
      ) ?? [],
    );
    if (!membership) {
      const schoolAdminMembership = await this.prisma.schoolMembership.findFirst({
        where: {
          authUserId: user.id,
          role: SchoolMembershipRole.SCHOOL_ADMIN,
          status: SchoolMembershipStatus.ACTIVE,
          school: { organisationId: organisation.id },
          roleAssignments: {
            some: {
              role: {
                code: "SCHOOL_ADMIN",
                permissions: { some: { permission: { code: "school.read" } } },
              },
            },
          },
        },
        select: { id: true },
      });
      if (!schoolAdminMembership) {
        throw new ForbiddenException("An active organisation or school administrator membership is required.");
      }
    }

    const canManageAdministrators = organisationPermissions.has("school.manage");
    const [schools, pendingApplications] = await Promise.all([
      this.prisma.school.findMany({
        where: { organisationId: organisation.id },
        orderBy: { name: "asc" },
        select: {
          id: true,
          name: true,
          slug: true,
          schoolCode: true,
          location: true,
          schoolType: true,
          status: true,
          discoverable: true,
          campuses: {
            orderBy: { isMainSite: "desc" },
            select: { id: true, name: true, address: true, isMainSite: true },
          },
          classArms: {
            orderBy: [{ academicYear: { startsOn: "desc" } }, { name: "asc" }],
            select: {
              id: true,
              name: true,
              grade: { select: { name: true } },
              campus: { select: { id: true, name: true } },
              academicYear: { select: { name: true } },
            },
          },
          memberships: {
            where: {
              role: SchoolMembershipRole.SCHOOL_ADMIN,
              ...(canManageAdministrators ? {} : { authUserId: user.id }),
            },
            select: { email: true, status: true },
            take: 1,
          },
        },
      }),
      membership
        ? this.prisma.schoolApplication.findMany({
            where: {
              organisationId: organisation.id,
              status: SchoolApplicationStatus.PENDING_REVIEW,
            },
            orderBy: { createdAt: "desc" },
            select: { id: true, schoolName: true, status: true, createdAt: true },
          })
        : Promise.resolve([]),
    ]);
    const teacherAccess = canManageAdministrators
      ? await Promise.all([
          this.prisma.schoolMembership.findMany({
            where: {
              role: SchoolMembershipRole.TEACHER,
              status: SchoolMembershipStatus.ACTIVE,
              authUserId: { not: null },
              school: { organisationId: organisation.id, status: SchoolStatus.ACTIVE },
              roleAssignments: {
                some: {
                  role: {
                    code: "TEACHER",
                    permissions: { some: { permission: { code: "teaching.workspace.access" } } },
                  },
                },
              },
            },
            orderBy: [{ school: { name: "asc" } }, { email: "asc" }],
            select: { id: true, email: true, school: { select: { id: true, name: true } } },
          }),
          this.prisma.teacherSchoolAccessGrant.findMany({
            where: {
              teacherMembership: {
                status: SchoolMembershipStatus.ACTIVE,
                school: { organisationId: organisation.id },
              },
              targetSchool: { organisationId: organisation.id, status: SchoolStatus.ACTIVE },
              revokedAt: null,
              expiresAt: { gt: new Date() },
            },
            orderBy: { expiresAt: "asc" },
            select: {
              id: true,
              reason: true,
              expiresAt: true,
              teacherMembership: {
                select: { id: true, email: true, school: { select: { id: true, name: true } } },
              },
              targetSchool: { select: { id: true, name: true } },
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
          }),
        ])
      : null;

    return {
      organisation: { name: organisation.name, slug: organisation.slug },
      capabilities: {
        canAddCampuses: canManageAdministrators,
        canRequestSchools: organisationPermissions.has("school.create"),
        canManageAdministrators,
      },
      schools,
      pendingApplications,
      teacherAccess: teacherAccess
        ? { teachers: teacherAccess[0], grants: teacherAccess[1] }
        : null,
    };
  }

  async createTeacherSchoolAccessGrant(
    organisationSlug: string,
    user: AuthenticatedUser,
    input: CreateTeacherSchoolAccessGrantDto,
  ) {
    const organisation = await this.authorizeOrganisationAdmin(
      organisationSlug,
      user,
      "school.manage",
    );
    const [teacher, targetSchool] = await Promise.all([
      this.prisma.schoolMembership.findFirst({
        where: {
          id: input.teacherMembershipId,
          role: SchoolMembershipRole.TEACHER,
          status: SchoolMembershipStatus.ACTIVE,
          authUserId: { not: null },
          school: { organisationId: organisation.id, status: SchoolStatus.ACTIVE },
          roleAssignments: {
            some: {
              role: {
                code: "TEACHER",
                permissions: { some: { permission: { code: "teaching.workspace.access" } } },
              },
            },
          },
        },
        select: { id: true, schoolId: true, authUserId: true, school: { select: { name: true } } },
      }),
      this.prisma.school.findFirst({
        where: {
          id: input.targetSchoolId,
          organisationId: organisation.id,
          status: SchoolStatus.ACTIVE,
        },
        select: { id: true, name: true },
      }),
    ]);
    if (!teacher) {
      throw new NotFoundException("Choose an active teacher in this organisation.");
    }
    if (!teacher.authUserId) {
      throw new ConflictException("The teacher must have an active verified account before access can be granted.");
    }
    const suspendedOrganisationAccess = await this.prisma.organisationMembership.findFirst({
      where: {
        organisationId: organisation.id,
        authUserId: teacher.authUserId,
        status: OrganisationMembershipStatus.SUSPENDED,
      },
      select: { id: true },
    });
    if (suspendedOrganisationAccess) {
      throw new ConflictException("The teacher's organisation access is suspended.");
    }
    if (!targetSchool) {
      throw new NotFoundException("Choose an active school in this organisation.");
    }
    if (teacher.schoolId === targetSchool.id) {
      throw new BadRequestException("Cross-school access must target a different school.");
    }

    const campuses = await this.prisma.campus.findMany({
      where: { id: { in: input.campusIds }, schoolId: targetSchool.id },
      select: { id: true },
    });
    if (campuses.length !== input.campusIds.length) {
      throw new BadRequestException("Every selected campus must belong to the target school.");
    }

    const classArms = await this.prisma.classArm.findMany({
      where: { id: { in: input.classArmIds }, schoolId: targetSchool.id },
      select: { id: true, campusId: true },
    });
    if (classArms.length !== input.classArmIds.length) {
      throw new BadRequestException("Every selected class must belong to the target school.");
    }
    if (classArms.some((classArm) => !input.campusIds.includes(classArm.campusId))) {
      throw new BadRequestException("Every selected class must be within an approved campus.");
    }

    const now = new Date();
    const expiresAt = new Date(input.expiresAt);
    if (
      Number.isNaN(expiresAt.getTime()) ||
      expiresAt <= now ||
      expiresAt.getTime() > now.getTime() + 365 * 24 * 60 * 60 * 1000
    ) {
      throw new BadRequestException("Access must expire within the next 365 days.");
    }
    const reason = input.reason.trim();
    if (reason.length < 8 || reason.length > 500) {
      throw new BadRequestException("Provide a reason between 8 and 500 characters.");
    }

    try {
      return await this.prisma.$transaction(async (transaction) => {
        const activeTeacher = await transaction.$queryRaw<{ id: string }[]>`
          SELECT "id"
          FROM "SchoolMembership"
          WHERE "id" = ${teacher.id}::uuid
            AND "status" = 'ACTIVE'::"SchoolMembershipStatus"
          FOR UPDATE
        `;
        if (!activeTeacher.length) {
          throw new ConflictException("The teacher's home-school membership is no longer active.");
        }
        const grant = await transaction.teacherSchoolAccessGrant.upsert({
          where: {
            teacherMembershipId_targetSchoolId: {
              teacherMembershipId: teacher.id,
              targetSchoolId: targetSchool.id,
            },
          },
          create: {
            teacherMembershipId: teacher.id,
            targetSchoolId: targetSchool.id,
            grantedByAuthId: user.id,
            reason,
            expiresAt,
            includeClassRosters: input.includeClassRosters ?? false,
            revocationReason: null,
            campuses: { create: input.campusIds.map((campusId) => ({ campusId })) },
            classArms: { create: input.classArmIds.map((classArmId) => ({ classArmId })) },
          },
          update: {
            grantedByAuthId: user.id,
            reason,
            expiresAt,
            revokedAt: null,
            revokedByAuthId: null,
            revocationReason: null,
            includeClassRosters: input.includeClassRosters ?? false,
            campuses: {
              deleteMany: {},
              create: input.campusIds.map((campusId) => ({ campusId })),
            },
            classArms: {
              deleteMany: {},
              create: input.classArmIds.map((classArmId) => ({ classArmId })),
            },
          },
          select: { id: true, expiresAt: true },
        });
        await transaction.auditEvent.create({
          data: {
            actorAuthId: user.id,
            actorEmail: user.email,
            action: "school.teacher.cross_school_access.granted",
            entityType: "teacher_school_access_grant",
            entityId: grant.id,
            details: {
              organisationId: organisation.id,
              teacherMembershipId: teacher.id,
              homeSchoolId: teacher.schoolId,
              targetSchoolId: targetSchool.id,
              campusIds: input.campusIds,
              classArmIds: input.classArmIds,
              includeClassRosters: input.includeClassRosters ?? false,
              expiresAt: expiresAt.toISOString(),
              reason,
            },
          },
        });
        return {
          id: grant.id,
          expiresAt: grant.expiresAt,
          teacher: { membershipId: teacher.id, homeSchool: teacher.school.name },
          targetSchool,
        };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictException("This teacher already has a current access grant for the target school.");
      }
      throw error;
    }
  }

  async revokeTeacherSchoolAccessGrant(
    organisationSlug: string,
    user: AuthenticatedUser,
    grantId: string,
  ) {
    const organisation = await this.authorizeOrganisationAdmin(
      organisationSlug,
      user,
      "school.manage",
    );
    const grant = await this.prisma.teacherSchoolAccessGrant.findFirst({
      where: {
        id: grantId,
        teacherMembership: { school: { organisationId: organisation.id } },
        targetSchool: { organisationId: organisation.id },
        revokedAt: null,
      },
      select: { id: true, targetSchoolId: true },
    });
    if (!grant) {
      throw new NotFoundException("Active teacher access grant not found.");
    }

    const revokedAt = new Date();
    await this.prisma.$transaction(async (transaction) => {
      const updated = await transaction.teacherSchoolAccessGrant.updateMany({
        where: { id: grant.id, revokedAt: null },
        data: {
          revokedAt,
          revokedByAuthId: user.id,
          revocationReason: "REVOKED_BY_ORGANISATION_ADMIN",
        },
      });
      if (updated.count !== 1) {
        throw new ConflictException("This teacher access grant has already changed.");
      }
      await transaction.auditEvent.create({
        data: {
          actorAuthId: user.id,
          actorEmail: user.email,
          action: "school.teacher.cross_school_access.revoked",
          entityType: "teacher_school_access_grant",
          entityId: grant.id,
          details: { organisationId: organisation.id, targetSchoolId: grant.targetSchoolId },
        },
      });
    });
    return { id: grant.id, revokedAt };
  }

  async submitOrganisationSchoolApplication(
    organisationSlug: string,
    user: AuthenticatedUser,
    input: CreateOrganisationSchoolApplicationDto,
  ) {
    const organisation = await this.authorizeOrganisationAdmin(organisationSlug, user, "school.create");
    const name = input.schoolName.trim();
    const firstCampusName = input.firstCampusName.trim();
    const schoolAddress = input.schoolAddress.trim();
    const location = input.location.trim();
    const contactName = input.contactName.trim();
    const contactPhone = input.contactPhone.trim();
    const administratorEmail = input.administratorEmail.trim().toLowerCase();
    const registrationNumber = input.registrationNumber?.trim() || null;
    const officialDomain = this.normalizeDomain(input.officialDomain);
    if (input.officialDomain?.trim() && !officialDomain) {
      throw new BadRequestException("Enter a valid official school domain.");
    }
    if (!name || !firstCampusName || !schoolAddress || !location || !contactName || !contactPhone) {
      throw new BadRequestException("School, first campus, address, location, and representative contact details are required.");
    }

    const existingSchool = await this.prisma.school.findFirst({
      where: { organisationId: organisation.id, name: { equals: name, mode: "insensitive" } },
      select: { id: true },
    });
    if (existingSchool) throw new ConflictException("A school with that name already exists in this organisation.");
    const activeStatuses = [
      SchoolApplicationStatus.PENDING_REVIEW,
      SchoolApplicationStatus.APPROVED,
      SchoolApplicationStatus.PROVISIONING,
      SchoolApplicationStatus.ACTIVE,
    ];
    const duplicate = await this.prisma.schoolApplication.findFirst({
      where: {
        status: { in: activeStatuses },
        OR: [
          { organisationId: organisation.id, schoolName: { equals: name, mode: "insensitive" } },
          ...(registrationNumber ? [{ registrationNumber: { equals: registrationNumber, mode: "insensitive" as const } }] : []),
          ...(officialDomain ? [{ officialDomain: { equals: officialDomain, mode: "insensitive" as const } }] : []),
        ],
      },
      select: { id: true },
    });
    if (duplicate) {
      throw new ConflictException("A current application already exists for this school, registration number, or official domain.");
    }

    const applicantEmail = user.email?.trim().toLowerCase();
    if (!applicantEmail || !user.emailConfirmedAt) {
      throw new ForbiddenException("Verify your email address before submitting a school application.");
    }
    return this.prisma.$transaction(async (transaction) => {
      const application = await transaction.schoolApplication.create({
        data: {
          organisationId: organisation.id,
          organisationName: organisation.name,
          schoolName: name,
          firstCampusName,
          schoolAddress,
          location,
          schoolType: input.schoolType,
          ownershipType: input.ownershipType,
          registrationNumber,
          officialDomain,
          contactName,
          contactPhone,
          contactEmail: applicantEmail,
          administratorEmail,
          applicantAuthId: user.id,
          expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        },
        select: { id: true, schoolName: true, status: true, createdAt: true },
      });
      await transaction.auditEvent.create({
        data: {
          actorAuthId: user.id,
          actorEmail: applicantEmail,
          action: "school.application.submitted",
          entityType: "school_application",
          entityId: application.id,
          details: { organisationId: organisation.id, schoolName: name, firstCampusName },
        },
      });
      return application;
    });
  }

  async inviteOrganisationSchoolAdministrator(
    organisationSlug: string,
    schoolId: string,
    user: AuthenticatedUser,
  ) {
    const organisation = await this.authorizeOrganisationAdmin(organisationSlug, user, "school.manage");
    const school = await this.prisma.school.findFirst({
      where: { id: schoolId, organisationId: organisation.id },
      select: { id: true, slug: true },
    });
    if (!school) throw new NotFoundException("School not found in this organisation.");
    await this.sendAdministratorInvite(school.id, school.slug, user);
    return { schoolId: school.id, invitationStatus: "INVITED" as const };
  }

  private async authorizeOrganisationAdmin(
    organisationSlug: string,
    user: AuthenticatedUser,
    permissionCode = "organisation.read",
  ) {
    const organisation = await this.findOrganisation(organisationSlug, user);
    const membership = await this.prisma.organisationMembership.findFirst({
      where: {
        organisationId: organisation.id,
        authUserId: user.id,
        status: OrganisationMembershipStatus.ACTIVE,
        roleAssignments: {
          some: {
            role: {
              code: "ORGANISATION_ADMIN",
              permissions: { some: { permission: { code: permissionCode } } },
            },
          },
        },
      },
      select: { id: true },
    });
    if (!membership) throw new ForbiddenException("An active organisation administrator membership is required.");
    return organisation;
  }

  private async findOrganisation(organisationSlug: string, user: AuthenticatedUser) {
    if (!user.emailConfirmedAt) {
      throw new ForbiddenException("Verify your email address before managing an organisation.");
    }
    const organisation = await this.prisma.organisation.findUnique({
      where: { slug: organisationSlug },
      select: { id: true, name: true, slug: true },
    });
    if (!organisation) throw new NotFoundException("Organisation not found.");
    return organisation;
  }

  async listPendingApplications() {
    const applications = await this.listApplicationsByStatus(SchoolApplicationStatus.PENDING_REVIEW);
    return applications.map(({ applicantAuthId: _applicantAuthId, ...application }) => application);
  }

  async listRejectedApplications() {
    const rejected = await this.listApplicationsByStatus(SchoolApplicationStatus.REJECTED);
    if (!rejected.length) return [];
    const later = await this.prisma.schoolApplication.findMany({
      where: {
        applicantAuthId: { in: [...new Set(rejected.map((entry) => entry.applicantAuthId))] },
        status: { not: SchoolApplicationStatus.DRAFT },
        createdAt: { gt: new Date(Math.min(...rejected.map((entry) => entry.createdAt.getTime()))) },
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true, applicantAuthId: true, supersedesApplicationId: true,
        schoolName: true, organisationName: true, status: true, createdAt: true,
      },
    });
    return rejected.map(({ applicantAuthId, ...entry }) => {
      const replacement = later.find((candidate) =>
        candidate.applicantAuthId === applicantAuthId && candidate.createdAt > entry.createdAt &&
        (candidate.supersedesApplicationId === entry.id ||
          (!candidate.supersedesApplicationId &&
            candidate.schoolName.trim().toLowerCase() === entry.schoolName.trim().toLowerCase() &&
            candidate.organisationName.trim().toLowerCase() === entry.organisationName.trim().toLowerCase())),
      );
      return { ...entry, supersededBy: replacement ? { id: replacement.id, status: replacement.status } : null };
    });
  }

  private async listApplicationsByStatus(status: SchoolApplicationStatus) {
    return this.prisma.schoolApplication.findMany({
      where: { status },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        schoolName: true,
        organisationName: true,
        firstCampusName: true,
        schoolAddress: true,
        location: true,
        schoolType: true,
        ownershipType: true,
        registrationNumber: true,
        officialDomain: true,
        contactName: true,
        contactPhone: true,
        contactEmail: true,
        administratorEmail: true,
        applicantAuthId: true,
        rejectionReason: true,
        reviewedAt: true,
        createdAt: true,
      },
    });
  }

  async getPlatformApplication(applicationId: string) {
    const application = await this.prisma.schoolApplication.findUnique({
      where: { id: applicationId },
      select: {
        id: true,
        organisationName: true,
        schoolName: true,
        firstCampusName: true,
        schoolAddress: true,
        location: true,
        schoolType: true,
        ownershipType: true,
        contactName: true,
        contactPhone: true,
        contactEmail: true,
        administratorEmail: true,
        applicantAuthId: true,
        status: true,
        reviewedAt: true,
        reviewedByAuthId: true,
        rejectionReason: true,
        createdAt: true,
        updatedAt: true,
        organisation: { select: { id: true, name: true, slug: true } },
        school: {
          select: {
            id: true,
            name: true,
            slug: true,
            schoolCode: true,
            status: true,
            campuses: { orderBy: { isMainSite: "desc" }, select: { id: true, name: true, address: true, isMainSite: true } },
          },
        },
      },
    });
    if (!application) throw new NotFoundException("School application not found.");
    return application;
  }

  async approveApplication(applicationId: string, actor: AuthenticatedUser) {
    const application = await this.prisma.schoolApplication.findUnique({
      where: { id: applicationId },
    });
    if (!application) {
      throw new NotFoundException("School application not found.");
    }
    if (application.status !== SchoolApplicationStatus.PENDING_REVIEW) {
      throw new ConflictException("Only pending school applications can be approved.");
    }

    const baseSlug = this.slugify(application.schoolName);
    if (!baseSlug) {
      throw new BadRequestException("The school name cannot be used to create a school URL.");
    }
    const existingOrganisation = application.organisationId
      ? await this.prisma.organisation.findUnique({
          where: { id: application.organisationId },
          select: { id: true, slug: true },
        })
      : null;
    if (application.organisationId && !existingOrganisation) {
      throw new NotFoundException("The organisation linked to this application no longer exists.");
    }
    let school: { id: string; slug: string; schoolCode: string };
    for (let attempt = 0; ; attempt += 1) {
      const slug = await this.uniqueSlug(baseSlug, attempt);
      const schoolCode = this.createSchoolCode();
      let organisationSlug: string;
      if (existingOrganisation) {
        organisationSlug = existingOrganisation.slug;
      } else {
        const baseOrganisationSlug = this.slugify(application.organisationName);
        if (!baseOrganisationSlug) {
          throw new BadRequestException("The organisation name cannot be used to create an organisation URL.");
        }
        organisationSlug = await this.uniqueOrganisationSlug(baseOrganisationSlug, attempt);
      }

      try {
        school = await this.prisma.$transaction(async (transaction) => {
          const targetOrganisation = existingOrganisation ?? await transaction.organisation.create({
            data: {
              name: application.organisationName,
              slug: organisationSlug,
              memberships: {
                create: {
                  email: application.contactEmail.toLowerCase(),
                  authUserId: application.applicantAuthId,
                  profile: { connect: { authUserId: application.applicantAuthId } },
                  role: OrganisationMembershipRole.ORGANISATION_ADMIN,
                  status: OrganisationMembershipStatus.ACTIVE,
                  acceptedAt: new Date(),
                  roleAssignments: {
                    create: { role: { connect: { code: "ORGANISATION_ADMIN" } } },
                  },
                },
              },
            },
            select: { id: true, slug: true },
          });
          const createdSchool = await transaction.school.create({
            data: {
              organisationId: targetOrganisation.id,
              name: application.schoolName,
              slug,
              schoolCode,
              location: application.location,
              schoolType: application.schoolType,
              address: application.schoolAddress,
              ownershipType: application.ownershipType,
              status: SchoolStatus.ONBOARDING,
              discoverable: false,
              campuses: {
                create: {
                  name: application.firstCampusName,
                  address: application.schoolAddress,
                  isMainSite: true,
                },
              },
              memberships: {
                create: {
                  email: application.administratorEmail,
                  role: SchoolMembershipRole.SCHOOL_ADMIN,
                  authUserId:
                    application.administratorEmail.toLowerCase() === application.contactEmail.toLowerCase()
                      ? application.applicantAuthId
                      : undefined,
                  status:
                    application.administratorEmail.toLowerCase() === application.contactEmail.toLowerCase()
                      ? SchoolMembershipStatus.ACTIVE
                      : SchoolMembershipStatus.INVITE_PENDING,
                  acceptedAt:
                    application.administratorEmail.toLowerCase() === application.contactEmail.toLowerCase()
                      ? new Date()
                      : undefined,
                  profile: application.administratorEmail.toLowerCase() === application.contactEmail.toLowerCase()
                    ? { connect: { authUserId: application.applicantAuthId } }
                    : undefined,
                  roleAssignments: {
                    create: { role: { connect: { code: "SCHOOL_ADMIN" } } },
                  },
                },
              },
            },
            select: { id: true, slug: true, schoolCode: true },
          });

          const reviewed = await transaction.schoolApplication.updateMany({
            where: {
              id: application.id,
              status: SchoolApplicationStatus.PENDING_REVIEW,
            },
            data: {
              status: SchoolApplicationStatus.APPROVED,
              reviewedAt: new Date(),
              reviewedByAuthId: actor.id,
              schoolId: createdSchool.id,
              organisationId: targetOrganisation.id,
            },
          });
          if (reviewed.count !== 1) {
            throw new ConflictException("This application has already been reviewed.");
          }

          if (!existingOrganisation) {
            await transaction.auditEvent.create({
              data: {
                actorAuthId: actor.id,
                actorEmail: actor.email,
                action: "organisation.provisioned",
                entityType: "organisation",
                entityId: targetOrganisation.id,
                details: { applicationId: application.id, slug: targetOrganisation.slug },
              },
            });
          }
          await transaction.auditEvent.create({
            data: {
              actorAuthId: actor.id,
              actorEmail: actor.email,
              action: "school.application.approved",
              entityType: "school",
              entityId: createdSchool.id,
              details: { applicationId: application.id, slug: createdSchool.slug },
            },
          });
          if (application.administratorEmail.toLowerCase() === application.contactEmail.toLowerCase()) {
            await transaction.auditEvent.create({
              data: {
                actorAuthId: actor.id,
                actorEmail: actor.email,
                action: "school.admin.assigned",
                entityType: "school",
                entityId: createdSchool.id,
                details: { email: application.administratorEmail },
              },
            });
          }

          return createdSchool;
        });
        break;
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002" && attempt < 4) {
          continue;
        }
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          throw new ConflictException("A unique school identifier could not be allocated. Please retry approval.");
        }
        throw error;
      }
    }

    const alreadyAuthenticated =
      application.administratorEmail.toLowerCase() === application.contactEmail.toLowerCase();
    let invitationStatus: "INVITED" | "ALREADY_AUTHENTICATED" | "INVITE_FAILED" = alreadyAuthenticated
      ? "ALREADY_AUTHENTICATED"
      : "INVITED";
    if (!alreadyAuthenticated) {
      try {
        await this.sendAdministratorInvite(school.id, school.slug, actor);
      } catch {
        invitationStatus = "INVITE_FAILED";
      }
    }

    return {
      id: school.id,
      slug: school.slug,
      schoolCode: school.schoolCode,
      administratorEmail: application.administratorEmail,
      invitationStatus,
    };
  }

  async rejectApplication(applicationId: string, reason: string, actor: AuthenticatedUser) {
    const application = await this.prisma.schoolApplication.findUnique({
      where: { id: applicationId },
      select: { id: true, status: true },
    });
    if (!application) {
      throw new NotFoundException("School application not found.");
    }
    if (application.status !== SchoolApplicationStatus.PENDING_REVIEW) {
      throw new ConflictException("Only pending school applications can be rejected.");
    }

    await this.prisma.$transaction(async (transaction) => {
      const reviewed = await transaction.schoolApplication.updateMany({
        where: { id: application.id, status: SchoolApplicationStatus.PENDING_REVIEW },
        data: {
          status: SchoolApplicationStatus.REJECTED,
          rejectionReason: reason.trim(),
          reviewedAt: new Date(),
          reviewedByAuthId: actor.id,
        },
      });
      if (reviewed.count !== 1) {
        throw new ConflictException("This application has already been reviewed.");
      }

      await transaction.auditEvent.create({
        data: {
          actorAuthId: actor.id,
          actorEmail: actor.email,
          action: "school.application.rejected",
          entityType: "school_application",
          entityId: application.id,
          details: { reason: reason.trim() },
        },
      });
    });

    return { id: application.id, status: SchoolApplicationStatus.REJECTED };
  }

  async listPlatformSchools() {
    return this.prisma.school.findMany({
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        organisationId: true,
        name: true,
        slug: true,
        schoolCode: true,
        location: true,
        status: true,
        discoverable: true,
        createdAt: true,
        memberships: {
          where: { role: SchoolMembershipRole.SCHOOL_ADMIN },
          select: { email: true, status: true },
          take: 1,
        },
        organisation: { select: { id: true, name: true, slug: true } },
        campuses: {
          orderBy: { isMainSite: "desc" },
          select: { id: true, name: true, address: true, isMainSite: true },
        },
      },
    });
  }

  async listPlatformOrganisations() {
    return this.prisma.organisation.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true, slug: true },
    });
  }

  async getPlatformSchoolDetail(schoolId: string) {
    const school = await this.prisma.school.findUnique({
      where: { id: schoolId },
      include: {
        organisation: { select: { id: true, name: true, slug: true } },
        application: {
          select: {
            id: true,
            status: true,
            contactName: true,
            contactEmail: true,
            contactPhone: true,
            registrationNumber: true,
            reviewedAt: true,
            createdAt: true,
          },
        },
        campuses: { orderBy: [{ isMainSite: "desc" }, { name: "asc" }], select: { id: true, name: true, code: true, address: true, isMainSite: true } },
        memberships: {
          orderBy: [{ role: "asc" }, { email: "asc" }],
          select: {
            id: true,
            email: true,
            role: true,
            status: true,
            createdAt: true,
            acceptedAt: true,
            invitations: { orderBy: { createdAt: "desc" }, take: 1, select: { id: true, status: true, expiresAt: true, sentAt: true } },
          },
        },
        students: {
          orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
          select: {
            id: true,
            studentNumber: true,
            firstName: true,
            lastName: true,
            loginMembership: { select: { id: true, status: true, email: true } },
            enrollments: {
              where: { status: EnrollmentStatus.ACTIVE },
              orderBy: { createdAt: "desc" },
              take: 1,
              select: {
                academicYear: { select: { name: true } },
                classArm: { select: { name: true, grade: { select: { name: true } } } },
              },
            },
          },
        },
        academicYears: {
          orderBy: { startsOn: "desc" },
          select: {
            id: true,
            name: true,
            status: true,
            startsOn: true,
            endsOn: true,
            terms: { orderBy: { order: "asc" }, select: { id: true, name: true, startsOn: true, endsOn: true, order: true } },
          },
        },
        grades: { orderBy: { displayOrder: "asc" }, select: { id: true, name: true, displayOrder: true } },
        classArms: {
          orderBy: { name: "asc" },
          select: { id: true, name: true, grade: { select: { name: true } }, campus: { select: { name: true } }, academicYear: { select: { name: true } } },
        },
        subjects: { orderBy: { name: "asc" }, select: { id: true, name: true, code: true } },
        subjectOfferings: {
          select: {
            id: true,
            subject: { select: { name: true } },
            classArm: { select: { name: true, grade: { select: { name: true } } } },
            term: { select: { name: true, academicYear: { select: { name: true } } } },
          },
        },
      },
    });
    if (!school) throw new NotFoundException("School not found.");

    const identityHistory = await this.prisma.auditEvent.findMany({
      where: {
        entityType: "school",
        entityId: school.id,
        action: "school.identity.updated",
      },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { actorEmail: true, details: true, createdAt: true },
    });
    const lifecycleHistory = await this.prisma.auditEvent.findMany({
      where: { entityType: "school", entityId: school.id, action: { in: ["school.suspended", "school.reactivated"] } },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: { action: true, actorEmail: true, details: true, createdAt: true },
    });
    const memberships = school.memberships;
    return {
      ...school,
      identityHistory,
      lifecycleHistory,
      summary: {
        teachers: memberships.filter((membership) => membership.role === SchoolMembershipRole.TEACHER).length,
        students: school.students.length,
        parents: memberships.filter((membership) => membership.role === SchoolMembershipRole.PARENT).length,
        campuses: school.campuses.length,
        classArms: school.classArms.length,
        subjectOfferings: school.subjectOfferings.length,
      },
    };
  }

  async updatePlatformSchoolIdentity(
    schoolId: string,
    actor: AuthenticatedUser,
    input: UpdatePlatformSchoolIdentityDto,
  ) {
    const school = await this.prisma.school.findUnique({
      where: { id: schoolId },
      select: {
        id: true,
        name: true,
        slug: true,
        organisationId: true,
        organisation: { select: { id: true, name: true } },
      },
    });
    if (!school) throw new NotFoundException("School not found.");
    const name = input.name.trim();
    const reason = input.reason.trim();
    if (name.length < 2 || reason.length < 8) {
      throw new BadRequestException("Provide a school name and a reason of at least eight characters.");
    }
    const organisation = await this.prisma.organisation.findUnique({
      where: { id: input.organisationId },
      select: { id: true, name: true },
    });
    if (!organisation) throw new NotFoundException("Destination organisation not found.");
    if (school.name === name && school.organisationId === organisation.id) {
      throw new ConflictException("The school name and organisation are unchanged.");
    }

    try {
      return await this.prisma.$transaction(async (transaction) => {
        const locked = await transaction.$queryRaw<{ id: string }[]>`
          SELECT "id" FROM "School" WHERE "id" = ${school.id}::uuid FOR UPDATE
        `;
        if (!locked.length) throw new NotFoundException("School not found.");
        const updated = await transaction.school.update({
          where: { id: school.id },
          data: { name, organisationId: organisation.id },
          select: { id: true, name: true, slug: true, organisationId: true },
        });
        let revokedGrantCount = 0;
        if (school.organisationId !== organisation.id) {
          const grants = await transaction.teacherSchoolAccessGrant.updateMany({
            where: {
              revokedAt: null,
              OR: [
                { targetSchoolId: school.id },
                { teacherMembership: { schoolId: school.id } },
              ],
            },
            data: {
              revokedAt: new Date(),
              revokedByAuthId: actor.id,
              revocationReason: "ORGANISATION_CHANGED",
            },
          });
          revokedGrantCount = grants.count;
        }
        await transaction.auditEvent.create({
          data: {
            actorAuthId: actor.id,
            actorEmail: actor.email,
            action: "school.identity.updated",
            entityType: "school",
            entityId: school.id,
            details: {
              oldName: school.name,
              newName: name,
              slug: school.slug,
              oldOrganisation: school.organisation,
              newOrganisation: organisation,
              reason,
              revokedGrantCount,
            },
          },
        });
        return { ...updated, organisation, revokedGrantCount };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictException("A school with this name already exists in the destination organisation.");
      }
      throw error;
    }
  }

  async suspendSchool(schoolId: string, actor: AuthenticatedUser, reason: string) {
    if (reason.trim().length < 8) throw new BadRequestException("Enter a suspension reason of at least 8 characters.");
    const school = await this.prisma.school.findUnique({
      where: { id: schoolId },
      select: { id: true, name: true, status: true, discoverable: true },
    });
    if (!school) throw new NotFoundException("School not found.");
    if (school.status === SchoolStatus.SUSPENDED) throw new ConflictException("This school is already suspended.");

    await this.prisma.$transaction(async (transaction) => {
      await transaction.school.update({
        where: { id: school.id },
        data: { status: SchoolStatus.SUSPENDED },
      });
      const revokedGrants = await transaction.teacherSchoolAccessGrant.updateMany({
        where: {
          revokedAt: null,
          OR: [
            { targetSchoolId: school.id },
            { teacherMembership: { schoolId: school.id } },
          ],
        },
        data: {
          revokedAt: new Date(),
          revokedByAuthId: actor.id,
          revocationReason: "SCHOOL_SUSPENDED",
        },
      });
      await transaction.auditEvent.create({
        data: {
          actorAuthId: actor.id,
          actorEmail: actor.email,
          action: "school.suspended",
          entityType: "school",
          entityId: school.id,
          details: { previousStatus: school.status, revokedGrantCount: revokedGrants.count, reason: reason.trim() },
        },
      });
    });
    return { id: school.id, name: school.name, status: SchoolStatus.SUSPENDED, discoverable: school.discoverable };
  }

  async reactivateSchool(schoolId: string, actor: AuthenticatedUser, reason: string) {
    if (reason.trim().length < 8) throw new BadRequestException("Enter a reactivation reason of at least 8 characters.");
    const school = await this.prisma.school.findUnique({
      where: { id: schoolId },
      include: { memberships: { where: { role: SchoolMembershipRole.SCHOOL_ADMIN }, select: { status: true }, take: 1 } },
    });
    if (!school) throw new NotFoundException("School not found.");
    if (school.status !== SchoolStatus.SUSPENDED) throw new ConflictException("Only a suspended school can be reactivated.");
    if (school.memberships[0]?.status !== SchoolMembershipStatus.ACTIVE) {
      throw new ConflictException("The first school administrator must be active before reactivation.");
    }

    await this.prisma.$transaction(async (transaction) => {
      await transaction.school.update({
        where: { id: school.id },
        data: { status: SchoolStatus.ACTIVE },
      });
      await transaction.auditEvent.create({
        data: {
          actorAuthId: actor.id,
          actorEmail: actor.email,
          action: "school.reactivated",
          entityType: "school",
          entityId: school.id,
          details: { previousStatus: SchoolStatus.SUSPENDED, discoverable: school.discoverable, reason: reason.trim() },
        },
      });
    });
    return { id: school.id, name: school.name, status: SchoolStatus.ACTIVE, discoverable: school.discoverable };
  }

  async activateSchool(schoolId: string, actor: AuthenticatedUser, discoverable: boolean) {
    const school = await this.prisma.school.findUnique({
      where: { id: schoolId },
      include: {
        memberships: {
          where: { role: SchoolMembershipRole.SCHOOL_ADMIN },
          select: { status: true },
          take: 1,
        },
      },
    });
    if (!school) {
      throw new NotFoundException("School not found.");
    }
    if (school.status !== SchoolStatus.ONBOARDING) {
      throw new ConflictException("Only an onboarding school can be activated.");
    }
    if (school.memberships[0]?.status !== SchoolMembershipStatus.ACTIVE) {
      throw new ConflictException("The first school administrator must accept the invitation before activation.");
    }

    const activeSchool = await this.prisma.$transaction(async (transaction) => {
      const changed = await transaction.school.updateMany({
        where: { id: school.id, status: SchoolStatus.ONBOARDING },
        data: { status: SchoolStatus.ACTIVE, discoverable },
      });
      if (changed.count !== 1) {
        throw new ConflictException("This school has already changed state.");
      }
      const updated = await transaction.school.findUniqueOrThrow({
        where: { id: school.id },
        select: { id: true, name: true, slug: true, schoolCode: true, discoverable: true },
      });
      await transaction.schoolApplication.updateMany({
        where: { schoolId: school.id, status: SchoolApplicationStatus.APPROVED },
        data: { status: SchoolApplicationStatus.ACTIVE },
      });
      await transaction.auditEvent.create({
        data: {
          actorAuthId: actor.id,
          actorEmail: actor.email,
          action: "school.activated",
          entityType: "school",
          entityId: school.id,
          details: { slug: school.slug, discoverable },
        },
      });
      return updated;
    });

    return activeSchool;
  }

  async inviteAdministratorAgain(schoolId: string, actor: AuthenticatedUser) {
    const school = await this.prisma.school.findUnique({
      where: { id: schoolId },
      select: { id: true, slug: true },
    });
    if (!school) {
      throw new NotFoundException("School not found.");
    }
    await this.sendAdministratorInvite(school.id, school.slug, actor);
    return { schoolId: school.id, invitationStatus: "INVITED" as const };
  }

  async listDiscoverableSchools(search?: string) {
    const query = search?.trim();
    return this.prisma.school.findMany({
      where: {
        status: SchoolStatus.ACTIVE,
        discoverable: true,
        ...(query
          ? {
              OR: [
                { name: { contains: query, mode: "insensitive" as const } },
                { location: { contains: query, mode: "insensitive" as const } },
                { schoolCode: { equals: query, mode: "insensitive" as const } },
              ],
            }
          : {}),
      },
      orderBy: { name: "asc" },
      take: 50,
      select: {
        id: true,
        name: true,
        slug: true,
        schoolCode: true,
        location: true,
        schoolType: true,
      },
    });
  }

  async getSchoolPortal(slug: string) {
    return this.prisma.school.findFirst({
      where: { slug },
      select: {
        id: true,
        name: true,
        slug: true,
        schoolCode: true,
        location: true,
        schoolType: true,
        discoverable: true,
        status: true,
      },
    });
  }

  async acceptInvitation(schoolSlug: string, roleName: string, user: AuthenticatedUser) {
    return this.verifyMembership(schoolSlug, roleName, user, true);
  }

  async verifyMembership(schoolSlug: string, roleName: string, user: AuthenticatedUser, accept = false) {
    const role = this.toMembershipRole(roleName);
    const requiredPermission = {
      [SchoolMembershipRole.SCHOOL_ADMIN]: "school.manage",
      [SchoolMembershipRole.TEACHER]: "teaching.workspace.access",
      [SchoolMembershipRole.STUDENT]: "student.learning.access",
      [SchoolMembershipRole.PARENT]: "guardian.child.read",
    }[role];
    const school = await this.prisma.school.findUnique({
      where: { slug: schoolSlug },
      select: {
        id: true,
        organisationId: true,
        name: true,
        slug: true,
        location: true,
        schoolCode: true,
        status: true,
      },
    });
    if (!school || school.status === SchoolStatus.SUSPENDED) {
      throw new NotFoundException("School workspace not found.");
    }
    if (!user.emailConfirmedAt) {
      throw new ForbiddenException("Verify your email address before entering a school workspace.");
    }

    const membership = await this.prisma.schoolMembership.findFirst({
      where: {
        schoolId: school.id,
        status: { not: SchoolMembershipStatus.SUSPENDED },
        roleAssignments: {
          some: {
            role: {
              code: role,
              permissions: { some: { permission: { code: requiredPermission } } },
            },
          },
        },
        OR: [
          { authUserId: user.id },
          {
            authUserId: null,
            email: { equals: user.email ?? "", mode: "insensitive" },
            status: {
              in: [
                SchoolMembershipStatus.INVITED,
                SchoolMembershipStatus.INVITE_PENDING,
                SchoolMembershipStatus.INVITE_FAILED,
              ],
            },
          },
        ],
      },
      select: { id: true, authUserId: true, email: true, status: true, role: true, studentId: true },
    });
    if (!membership || (role === SchoolMembershipRole.SCHOOL_ADMIN && membership.status !== SchoolMembershipStatus.ACTIVE)) {
      if (role === SchoolMembershipRole.SCHOOL_ADMIN) {
        const organisationAdmin = await this.prisma.organisationMembership.findFirst({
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
        });
        if (organisationAdmin) {
          return {
            allowed: true,
            role,
            schoolStatus: school.status,
            membershipStatus: SchoolMembershipStatus.ACTIVE,
            newlyAccepted: false,
            activationRequired: school.status === SchoolStatus.ONBOARDING,
            school: { name: school.name, slug: school.slug, location: school.location, schoolCode: school.schoolCode },
          };
        }
      }
    }
    if (!membership) {
      if (role === SchoolMembershipRole.TEACHER) {
        const placement = await this.prisma.teacherPlacement.findFirst({
          where: { schoolId: school.id, cancelledAt: null, status: "APPROVED", startsAt: { lte: new Date() }, OR: [{ endsAt: null }, { endsAt: { gt: new Date() } }],
            assignment: { status: "ACTIVE", teacher: { authUserId: user.id, status: SchoolMembershipStatus.ACTIVE,
              role: SchoolMembershipRole.TEACHER, school: { organisationId: school.organisationId, status: SchoolStatus.ACTIVE } } } },
          select: { endsAt: true },
        });
        if (placement && school.status === SchoolStatus.ACTIVE) return {
          allowed: true, role, accessMode: "TEMPORARY" as const, schoolStatus: school.status,
          membershipStatus: SchoolMembershipStatus.ACTIVE, newlyAccepted: false, activationRequired: false,
          school: { name: school.name, slug: school.slug, location: school.location, schoolCode: school.schoolCode },
        };
        const grant = await this.prisma.teacherSchoolAccessGrant.findFirst({
          where: {
            targetSchoolId: school.id,
            revokedAt: null,
            expiresAt: { gt: new Date() },
            teacherMembership: {
              authUserId: user.id,
              role: SchoolMembershipRole.TEACHER,
              status: SchoolMembershipStatus.ACTIVE,
              school: {
                organisationId: school.organisationId,
                status: SchoolStatus.ACTIVE,
                organisation: {
                  memberships: {
                    none: {
                      authUserId: user.id,
                      status: OrganisationMembershipStatus.SUSPENDED,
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
            expiresAt: true,
            campuses: { select: { campus: { select: { id: true, name: true } } } },
          },
        });
        if (grant && school.status === SchoolStatus.ACTIVE) {
          return {
            allowed: true,
            role,
            accessMode: "READ_ONLY",
            schoolStatus: school.status,
            membershipStatus: SchoolMembershipStatus.ACTIVE,
            newlyAccepted: false,
            activationRequired: false,
            readOnlyAccess: {
              expiresAt: grant.expiresAt,
              campuses: grant.campuses.map(({ campus }) => campus),
            },
            school: { name: school.name, slug: school.slug, location: school.location, schoolCode: school.schoolCode },
          };
        }
      }
      throw new ForbiddenException("Your account does not have this role at the selected school.");
    }

    if (membership.status !== SchoolMembershipStatus.ACTIVE && !accept) {
      throw new ConflictException("Accept the school invitation before entering this workspace.");
    }

    const existingAccountAssignment =
      membership.authUserId === user.id &&
      membership.status === SchoolMembershipStatus.INVITE_PENDING;
    if (membership.status !== SchoolMembershipStatus.ACTIVE && !existingAccountAssignment) {
      const invitation = await this.prisma.invitation.findFirst({
        where: { schoolMembershipId: membership.id, status: "SENT" },
        orderBy: { createdAt: "desc" },
        select: { id: true, expiresAt: true },
      });
      if (!invitation || invitation.expiresAt <= new Date()) {
        await this.prisma.$transaction([
          ...(invitation
            ? [this.prisma.invitation.update({ where: { id: invitation.id }, data: { status: "EXPIRED" } })]
            : []),
          this.prisma.schoolMembership.update({
            where: { id: membership.id },
            data: { status: SchoolMembershipStatus.INVITE_FAILED },
          }),
        ]);
        throw new GoneException("This invitation has expired or is no longer valid. Ask the school to send a new invitation.");
      }
    }

    let membershipStatus = membership.status;
    let newlyAccepted = false;
    if (
      accept &&
      (membership.authUserId === null ||
        membershipStatus === SchoolMembershipStatus.INVITED ||
        existingAccountAssignment)
    ) {
      newlyAccepted =
        membership.authUserId === null ||
        membershipStatus === SchoolMembershipStatus.INVITED;
      await this.prisma.$transaction(async (transaction) => {
        const profile = await upsertProfileForAuthUser(
          transaction,
          user.id,
          user.email ?? membership.email,
        );
        await transaction.schoolMembership.update({
          where: { id: membership.id },
          data: {
            authUserId: user.id,
            profileId: profile.id,
            status: SchoolMembershipStatus.ACTIVE,
            acceptedAt: new Date(),
          },
        });
        if (membership.role === SchoolMembershipRole.STUDENT && membership.studentId) {
          await transaction.studentProfile.updateMany({
            where: { studentId: membership.studentId },
            data: { profileId: profile.id },
          });
        }
        if (membership.role === SchoolMembershipRole.PARENT) {
          await transaction.guardianRelationship.updateMany({
            where: { guardianMembershipId: membership.id, status: "PENDING" },
            data: { profileId: profile.id, status: "ACTIVE" },
          });
        }
        await transaction.auditEvent.create({
          data: {
            actorAuthId: user.id,
            actorEmail: user.email,
            action: "school.membership.accepted",
            entityType: "school_membership",
            entityId: membership.id,
            details: { schoolId: school.id, role },
          },
        });
        if (role === SchoolMembershipRole.SCHOOL_ADMIN) {
          await transaction.organisationMembership.updateMany({
            where: {
              organisationId: school.organisationId,
              role: OrganisationMembershipRole.ORGANISATION_ADMIN,
              status: OrganisationMembershipStatus.INVITE_PENDING,
              OR: [
                { authUserId: user.id },
                { authUserId: null, email: { equals: membership.email, mode: "insensitive" } },
              ],
            },
            data: {
              authUserId: user.id,
              profileId: profile.id,
              status: OrganisationMembershipStatus.ACTIVE,
              acceptedAt: new Date(),
            },
          });
          await transaction.invitation.updateMany({
            where: {
              organisationMembership: {
                organisationId: school.organisationId,
                authUserId: user.id,
              },
              status: { in: ["SENT", "PENDING", "FAILED"] },
            },
            data: { status: "ACCEPTED", acceptedAt: new Date() },
          });
        }
        await transaction.invitation.updateMany({
          where: { schoolMembershipId: membership.id, status: { in: ["SENT", "PENDING", "FAILED"] } },
          data: { status: "ACCEPTED", acceptedAt: new Date() },
        });
      });
      membershipStatus = SchoolMembershipStatus.ACTIVE;
    }

    if (membershipStatus !== SchoolMembershipStatus.ACTIVE) {
      throw new ForbiddenException("This school membership is not active.");
    }

    return {
      allowed: true,
      role,
      schoolStatus: school.status,
      membershipStatus,
      accessMode: "HOME",
      newlyAccepted,
      activationRequired: school.status === SchoolStatus.ONBOARDING,
      school: {
        name: school.name,
        slug: school.slug,
        location: school.location,
        schoolCode: school.schoolCode,
      },
    };
  }

  private async sendAdministratorInvite(
    schoolId: string,
    schoolSlug: string,
    actor: AuthenticatedUser,
  ) {
    const membership = await this.prisma.schoolMembership.findFirst({
      where: { schoolId, role: SchoolMembershipRole.SCHOOL_ADMIN },
      select: { id: true, email: true, status: true },
    });
    if (!membership) {
      throw new NotFoundException("The first school administrator membership was not found.");
    }
    if (membership.status === SchoolMembershipStatus.ACTIVE) {
      throw new ConflictException("The school administrator has already accepted the invitation.");
    }
    if (
      membership.status !== SchoolMembershipStatus.INVITE_PENDING &&
      membership.status !== SchoolMembershipStatus.INVITE_FAILED &&
      membership.status !== SchoolMembershipStatus.INVITED
    ) {
      throw new ConflictException("An administrator invitation is already in progress or has already been sent.");
    }

    const claimed = await this.prisma.schoolMembership.updateMany({
      where: { id: membership.id, status: membership.status },
      data: { status: SchoolMembershipStatus.INVITE_SENDING },
    });
    if (claimed.count !== 1) {
      throw new ConflictException("The administrator invitation is already being processed.");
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
          "SCHOOL_PORTAL_ORIGIN or WEB_ORIGIN must be configured before administrator invitations can be sent.",
        );
      }
      const redirectTo = `${origin}/s/${encodeURIComponent(schoolSlug)}/workspace/school-admin`;
      const invitedUser = await this.auth.inviteOrRecoverUserByEmail(membership.email, redirectTo);
      await this.prisma.$transaction([
        this.prisma.schoolMembership.update({
          where: { id: membership.id },
          data: { authUserId: invitedUser.id, status: SchoolMembershipStatus.INVITED },
        }),
        this.prisma.invitation.update({
          where: { id: invitation.id },
          data: { status: "SENT", providerUserId: invitedUser.id, sentAt: new Date() },
        }),
        this.prisma.auditEvent.create({
          data: {
            actorAuthId: actor.id,
            actorEmail: actor.email,
            action: "school.admin.invited",
            entityType: "school",
            entityId: schoolId,
            details: { email: membership.email },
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
            action: "school.admin.invite_failed",
            entityType: "school",
            entityId: schoolId,
            details: { email: membership.email },
          },
        }),
      ]);
      throw error;
    }
  }

  private async uniqueSlug(baseSlug: string, attempt: number) {
    if (attempt === 0 && !(await this.prisma.school.findUnique({ where: { slug: baseSlug }, select: { id: true } }))) {
      return baseSlug;
    }

    return `${baseSlug}-${randomBytes(3).toString("hex")}`;
  }

  private async uniqueOrganisationSlug(baseSlug: string, attempt: number) {
    if (attempt === 0 && !(await this.prisma.organisation.findUnique({ where: { slug: baseSlug }, select: { id: true } }))) {
      return baseSlug;
    }

    return `${baseSlug}-${randomBytes(3).toString("hex")}`;
  }

  private normalizeDomain(value?: string) {
    if (!value?.trim()) return null;
    let domain = value.trim().toLowerCase();
    domain = domain.replace(/^https?:\/\//, "").split(/[/?#]/)[0] ?? "";
    domain = domain.replace(/^www\./, "").replace(/\.$/, "");
    if (!/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain)) {
      return null;
    }
    return domain;
  }

  private createSchoolCode() {
    return `SS-${randomBytes(4).toString("hex").toUpperCase()}`;
  }

  private slugify(value: string) {
    return value
      .normalize("NFKD")
      .replace(/\p{Diacritic}/gu, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  }

  private toMembershipRole(value: string): SchoolMembershipRole {
    const roles: Record<string, SchoolMembershipRole> = {
      "school-admin": SchoolMembershipRole.SCHOOL_ADMIN,
      teacher: SchoolMembershipRole.TEACHER,
      student: SchoolMembershipRole.STUDENT,
      parent: SchoolMembershipRole.PARENT,
    };
    const role = roles[value];
    if (!role) {
      throw new BadRequestException("The requested school workspace role is not supported.");
    }
    return role;
  }
}
