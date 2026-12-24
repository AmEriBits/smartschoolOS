import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import {
  InvitationStatus,
  OrganisationMembershipStatus,
  SchoolApplicationStatus,
  SchoolMembershipStatus,
} from "@prisma/client";
import { PrismaService } from "../../database/prisma.service";

@Injectable()
export class InvitationExpiryService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(InvitationExpiryService.name);
  private expiryTimer: NodeJS.Timeout | undefined;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    void this.runNow().catch((error: unknown) => this.logger.error("Initial invitation expiry pass failed", error));
    this.expiryTimer = setInterval(() => {
      void this.runNow().catch((error: unknown) =>
        this.logger.error("Recurring invitation and access-grant expiry pass failed", error),
      );
    }, 60_000);
    this.expiryTimer.unref();
  }

  onModuleDestroy() {
    if (this.expiryTimer) clearInterval(this.expiryTimer);
  }

  async runNow() {
    const now = new Date();
    const stalledAt = new Date(now.getTime() - 10 * 60 * 1000);
    await this.prisma.$transaction([
      this.prisma.schoolApplication.updateMany({
        where: {
          status: { in: [SchoolApplicationStatus.DRAFT, SchoolApplicationStatus.PENDING_REVIEW] },
          expiresAt: { lte: now },
        },
        data: { status: SchoolApplicationStatus.EXPIRED },
      }),
      this.prisma.invitation.updateMany({
        where: { status: InvitationStatus.SENDING, createdAt: { lte: stalledAt } },
        data: { status: InvitationStatus.FAILED, lastError: "Invitation delivery did not finish." },
      }),
      this.prisma.invitation.updateMany({
        where: { status: InvitationStatus.SENT, expiresAt: { lte: now } },
        data: { status: InvitationStatus.EXPIRED },
      }),
      this.prisma.schoolMembership.updateMany({
        where: {
          status: SchoolMembershipStatus.INVITED,
          invitations: { some: { status: InvitationStatus.EXPIRED }, none: { status: InvitationStatus.SENT, expiresAt: { gt: now } } },
        },
        data: { status: SchoolMembershipStatus.INVITE_FAILED },
      }),
      this.prisma.schoolMembership.updateMany({
        where: {
          status: SchoolMembershipStatus.INVITE_SENDING,
          invitations: { some: { status: InvitationStatus.FAILED, createdAt: { lte: stalledAt } }, none: { status: InvitationStatus.SENDING, createdAt: { gt: stalledAt } } },
        },
        data: { status: SchoolMembershipStatus.INVITE_FAILED },
      }),
    ]);
    const expiredGrants = await this.prisma.teacherSchoolAccessGrant.findMany({
      where: { revokedAt: null, expiresAt: { lte: now } },
      select: { id: true, targetSchoolId: true, teacherMembershipId: true },
    });
    let revokedGrantCount = 0;
    for (const grant of expiredGrants) {
      const revoked = await this.prisma.$transaction(async (transaction) => {
        const updated = await transaction.teacherSchoolAccessGrant.updateMany({
          where: { id: grant.id, revokedAt: null, expiresAt: { lte: now } },
          data: {
            revokedAt: now,
            revocationReason: "EXPIRED",
          },
        });
        if (updated.count !== 1) return false;
        await transaction.auditEvent.create({
          data: {
            action: "school.teacher.cross_school_access.expired",
            entityType: "teacher_school_access_grant",
            entityId: grant.id,
            details: {
              targetSchoolId: grant.targetSchoolId,
              teacherMembershipId: grant.teacherMembershipId,
              expiredAt: now.toISOString(),
            },
          },
        });
        return true;
      });
      if (revoked) revokedGrantCount += 1;
    }
    const suspendedOrganisationMemberships = await this.prisma.organisationMembership.findMany({
      where: {
        authUserId: { not: null },
        status: OrganisationMembershipStatus.SUSPENDED,
      },
      select: { authUserId: true, organisationId: true },
    });
    let suspendedGrantCount = 0;
    for (const membership of suspendedOrganisationMemberships) {
      if (!membership.authUserId) continue;
      const grants = await this.prisma.teacherSchoolAccessGrant.findMany({
        where: {
          revokedAt: null,
          teacherMembership: {
            authUserId: membership.authUserId,
            school: { organisationId: membership.organisationId },
          },
        },
        select: { id: true, targetSchoolId: true, teacherMembershipId: true },
      });
      for (const grant of grants) {
        const revoked = await this.prisma.$transaction(async (transaction) => {
          const updated = await transaction.teacherSchoolAccessGrant.updateMany({
            where: { id: grant.id, revokedAt: null },
            data: {
              revokedAt: now,
              revocationReason: "ORGANISATION_ACCESS_SUSPENDED",
            },
          });
          if (updated.count !== 1) return false;
          await transaction.auditEvent.create({
            data: {
              action: "school.teacher.cross_school_access.revoked",
              entityType: "teacher_school_access_grant",
              entityId: grant.id,
              details: {
                targetSchoolId: grant.targetSchoolId,
                teacherMembershipId: grant.teacherMembershipId,
                reason: "ORGANISATION_ACCESS_SUSPENDED",
                revokedAt: now.toISOString(),
              },
            },
          });
          return true;
        });
        if (revoked) suspendedGrantCount += 1;
      }
    }
    return {
      expiredAt: now.toISOString(),
      processed: true,
      revokedGrantCount,
      suspendedGrantCount,
    };
  }
}
