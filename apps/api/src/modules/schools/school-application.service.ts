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
import { PrismaService } from "../../database/prisma.service";
import type { CreateOrganisationSchoolDto, CreateSchoolApplicationDto } from "./school-application.dto";

@Injectable()
export class SchoolApplicationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: SupabaseAuthService,
    private readonly config: ConfigService,
  ) {}

  async submitApplication(user: AuthenticatedUser, input: CreateSchoolApplicationDto) {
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
    if (!organisationName || !schoolName || !firstCampusName || !schoolAddress || !location || !contactName || !contactPhone) {
      throw new BadRequestException("Organisation, school, campus, address, location, and representative contact details are required.");
    }

    const existing = await this.prisma.schoolApplication.findFirst({
      where: {
        applicantAuthId: user.id,
        schoolName: { equals: schoolName, mode: "insensitive" },
        status: SchoolApplicationStatus.PENDING_REVIEW,
      },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException("You already have a pending application for this school.");
    }

    return this.prisma.$transaction(async (transaction) => {
      const profile = await transaction.profile.upsert({
        where: { authUserId: user.id },
        create: { authUserId: user.id, email: applicantEmail.toLowerCase() },
        update: { email: applicantEmail.toLowerCase() },
        select: { id: true },
      });
      const application = await transaction.schoolApplication.create({
        data: {
          organisationName,
          schoolName,
          firstCampusName,
          schoolAddress,
          location,
          schoolType: input.schoolType,
          ownershipType: input.ownershipType,
          registrationNumber: input.registrationNumber?.trim() || null,
          contactName,
          contactPhone,
          contactEmail: applicantEmail,
          administratorEmail: input.administratorEmail.trim().toLowerCase(),
          applicantAuthId: user.id,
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
          contactName: true,
          contactPhone: true,
          contactEmail: true,
          administratorEmail: true,
          status: true,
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

  async getLatestApplication(userId: string) {
    return this.prisma.schoolApplication.findFirst({
      where: { applicantAuthId: userId },
      orderBy: { createdAt: "desc" },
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
  }

  async listOrganisationSchools(organisationSlug: string, user: AuthenticatedUser) {
    const organisation = await this.authorizeOrganisationAdmin(organisationSlug, user);
    return this.prisma.school.findMany({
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
        memberships: {
          where: { role: SchoolMembershipRole.SCHOOL_ADMIN },
          select: { email: true, status: true },
          take: 1,
        },
      },
    });
  }

  async createOrganisationSchool(
    organisationSlug: string,
    user: AuthenticatedUser,
    input: CreateOrganisationSchoolDto,
  ) {
    const organisation = await this.authorizeOrganisationAdmin(organisationSlug, user, "school.create");
    const name = input.schoolName.trim();
    const firstCampusName = input.firstCampusName.trim();
    const location = input.location.trim();
    const administratorEmail = input.administratorEmail.trim().toLowerCase();
    if (!name || !firstCampusName || !location) {
      throw new BadRequestException("School name, first campus, and location are required.");
    }

    const baseSlug = this.slugify(name);
    if (!baseSlug) throw new BadRequestException("The school name cannot be used to create a school URL.");
    const existingSchool = await this.prisma.school.findFirst({
      where: { organisationId: organisation.id, name: { equals: name, mode: "insensitive" } },
      select: { id: true },
    });
    if (existingSchool) throw new ConflictException("A school with that name already exists in this organisation.");
    const assignToCurrentUser = administratorEmail === user.email?.toLowerCase();
    let createdSchool: { id: string; name: string; slug: string; schoolCode: string };
    for (let attempt = 0; ; attempt += 1) {
      const slug = await this.uniqueSlug(baseSlug, attempt);
      const schoolCode = this.createSchoolCode();
      try {
        createdSchool = await this.prisma.$transaction(async (transaction) => {
          const school = await transaction.school.create({
            data: {
              organisationId: organisation.id,
              name,
              slug,
              schoolCode,
              location,
              schoolType: input.schoolType,
              status: SchoolStatus.ONBOARDING,
              discoverable: false,
              campuses: { create: { name: firstCampusName, address: location, isMainSite: true } },
              memberships: {
                create: {
                  email: administratorEmail,
                  role: SchoolMembershipRole.SCHOOL_ADMIN,
                  authUserId: assignToCurrentUser ? user.id : undefined,
                  status: assignToCurrentUser ? SchoolMembershipStatus.ACTIVE : SchoolMembershipStatus.INVITE_PENDING,
                  acceptedAt: assignToCurrentUser ? new Date() : undefined,
                  profile: assignToCurrentUser ? { connect: { authUserId: user.id } } : undefined,
                  roleAssignments: {
                    create: { role: { connect: { code: "SCHOOL_ADMIN" } } },
                  },
                },
              },
            },
            select: { id: true, name: true, slug: true, schoolCode: true },
          });
          await transaction.auditEvent.create({
            data: {
              actorAuthId: user.id,
              actorEmail: user.email,
              action: "school.provisioned",
              entityType: "school",
              entityId: school.id,
              details: { organisationId: organisation.id, firstCampusName, location },
            },
          });
          return school;
        });
        break;
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          const target = error.meta?.target;
          const targetName = Array.isArray(target) ? target.join(",") : String(target ?? "");
          if (targetName.includes("organisationId") && targetName.includes("name")) {
            throw new ConflictException("A school with that name already exists in this organisation.");
          }
        }
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002" && attempt < 4) {
          continue;
        }
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          throw new ConflictException("A unique school identifier could not be allocated. Please retry.");
        }
        throw error;
      }
    }

    let invitationStatus: "INVITED" | "ALREADY_AUTHENTICATED" | "INVITE_FAILED" = assignToCurrentUser
      ? "ALREADY_AUTHENTICATED"
      : "INVITED";
    if (!assignToCurrentUser) {
      try {
        await this.sendAdministratorInvite(createdSchool.id, createdSchool.slug, user);
      } catch {
        invitationStatus = "INVITE_FAILED";
      }
    }
    return {
      ...createdSchool,
      administratorEmail,
      invitationStatus,
    };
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
    if (!user.emailConfirmedAt) {
      throw new ForbiddenException("Verify your email address before managing an organisation.");
    }
    const organisation = await this.prisma.organisation.findUnique({
      where: { slug: organisationSlug },
      select: { id: true, name: true, slug: true },
    });
    if (!organisation) throw new NotFoundException("Organisation not found.");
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

  async listPendingApplications() {
    return this.prisma.schoolApplication.findMany({
      where: { status: SchoolApplicationStatus.PENDING_REVIEW },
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
        contactName: true,
        contactPhone: true,
        contactEmail: true,
        administratorEmail: true,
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
    const baseOrganisationSlug = this.slugify(application.organisationName);
    if (!baseOrganisationSlug) {
      throw new BadRequestException("The organisation name cannot be used to create an organisation URL.");
    }

    let school: { id: string; slug: string; schoolCode: string };
    for (let attempt = 0; ; attempt += 1) {
      const slug = await this.uniqueSlug(baseSlug, attempt);
      const schoolCode = this.createSchoolCode();
      const organisationSlug = await this.uniqueOrganisationSlug(baseOrganisationSlug, attempt);

      try {
        school = await this.prisma.$transaction(async (transaction) => {
          const createdOrganisation = await transaction.organisation.create({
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
            select: { id: true },
          });
          const createdSchool = await transaction.school.create({
            data: {
              organisationId: createdOrganisation.id,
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
              organisationId: createdOrganisation.id,
            },
          });
          if (reviewed.count !== 1) {
            throw new ConflictException("This application has already been reviewed.");
          }

          await transaction.auditEvent.create({
            data: {
              actorAuthId: actor.id,
              actorEmail: actor.email,
              action: "organisation.provisioned",
              entityType: "organisation",
              entityId: createdOrganisation.id,
              details: { applicationId: application.id, slug: organisationSlug },
            },
          });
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

  async activateSchool(schoolId: string, actor: AuthenticatedUser) {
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
        data: { status: SchoolStatus.ACTIVE, discoverable: true },
      });
      if (changed.count !== 1) {
        throw new ConflictException("This school has already changed state.");
      }
      const updated = await transaction.school.findUniqueOrThrow({
        where: { id: school.id },
        select: { id: true, name: true, slug: true, schoolCode: true },
      });
      await transaction.auditEvent.create({
        data: {
          actorAuthId: actor.id,
          actorEmail: actor.email,
          action: "school.activated",
          entityType: "school",
          entityId: school.id,
          details: { slug: school.slug },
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

  async getDiscoverableSchool(slug: string) {
    return this.prisma.school.findFirst({
      where: { slug, status: SchoolStatus.ACTIVE, discoverable: true },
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
      throw new ForbiddenException("Your account does not have this role at the selected school.");
    }

    if (membership.status !== SchoolMembershipStatus.ACTIVE && !accept) {
      throw new ConflictException("Accept the school invitation before entering this workspace.");
    }

    if (membership.status !== SchoolMembershipStatus.ACTIVE) {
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
    if (accept && (membership.authUserId === null || membershipStatus === SchoolMembershipStatus.INVITED)) {
      await this.prisma.$transaction(async (transaction) => {
        const profile = await transaction.profile.upsert({
          where: { authUserId: user.id },
          create: { authUserId: user.id, email: (user.email ?? membership.email).toLowerCase() },
          update: { email: (user.email ?? membership.email).toLowerCase() },
          select: { id: true },
        });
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
            where: { guardianMembershipId: membership.id },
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
      newlyAccepted = true;
    }

    if (membershipStatus !== SchoolMembershipStatus.ACTIVE) {
      throw new ForbiddenException("This school membership is not active.");
    }

    return {
      allowed: true,
      role,
      schoolStatus: school.status,
      membershipStatus,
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
      membership.status !== SchoolMembershipStatus.INVITE_FAILED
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
      const invitedUser = await this.auth.inviteUserByEmail(membership.email, redirectTo);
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
