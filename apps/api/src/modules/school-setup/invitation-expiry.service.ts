import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { InvitationStatus, SchoolApplicationStatus, SchoolMembershipStatus } from "@prisma/client";
import { PrismaService } from "../../database/prisma.service";

@Injectable()
export class InvitationExpiryService implements OnModuleInit {
  private readonly logger = new Logger(InvitationExpiryService.name);

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    void this.runNow().catch((error: unknown) => this.logger.error("Initial invitation expiry pass failed", error));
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
    return { expiredAt: now.toISOString(), processed: true };
  }
}
