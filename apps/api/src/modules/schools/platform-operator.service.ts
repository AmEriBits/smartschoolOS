import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import {
  PlatformOperatorRole,
  PlatformOperatorStatus,
  Prisma,
} from "@prisma/client";
import type { AuthenticatedUser } from "../../auth/authenticated-user";
import { SupabaseAuthService } from "../../auth/supabase-auth.service";
import { PrismaService } from "../../database/prisma.service";

@Injectable()
export class PlatformOperatorService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: SupabaseAuthService,
    private readonly config: ConfigService,
  ) {}

  async getCurrentOperator(user: AuthenticatedUser) {
    const operator = await this.prisma.platformOperator.findUnique({
      where: { authUserId: user.id },
      select: { id: true, email: true, role: true, status: true },
    });
    if (!operator) {
      throw new ForbiddenException("This account is not an authorized SmartSchools platform operator.");
    }
    return operator;
  }

  async acceptInvitation(user: AuthenticatedUser) {
    const operator = await this.prisma.platformOperator.findUnique({
      where: { authUserId: user.id },
    });
    if (
      !operator ||
      operator.email.toLowerCase() !== user.email?.toLowerCase() ||
      !user.emailConfirmedAt
    ) {
      throw new ForbiddenException("A verified operator invitation is required to activate this account.");
    }
    if (operator.status === PlatformOperatorStatus.REVOKED) {
      throw new ForbiddenException("This platform operator invitation has been revoked.");
    }
    if (operator.status === PlatformOperatorStatus.ACTIVE) {
      return { status: operator.status };
    }

    const now = new Date();
    return this.prisma.$transaction(async (transaction) => {
      const updated = await transaction.platformOperator.update({
        where: { id: operator.id },
        data: { status: PlatformOperatorStatus.ACTIVE, acceptedAt: now },
        select: { id: true, status: true },
      });
      await transaction.auditEvent.create({
        data: {
          actorAuthId: user.id,
          actorEmail: user.email,
          action: "platform.operator.invitation.accepted",
          entityType: "PLATFORM_OPERATOR",
          entityId: updated.id,
          details: { email: operator.email },
        },
      });
      return { status: updated.status };
    });
  }

  listOperators() {
    return this.prisma.platformOperator.findMany({
      orderBy: [{ createdAt: "desc" }, { email: "asc" }],
      select: {
        id: true,
        email: true,
        role: true,
        status: true,
        invitedAt: true,
        acceptedAt: true,
      },
    });
  }

  async invite(user: AuthenticatedUser, emailInput: string, role: PlatformOperatorRole) {
    const email = emailInput.trim().toLowerCase();
    const existing = await this.prisma.platformOperator.findUnique({ where: { email } });
    if (existing && existing.status !== PlatformOperatorStatus.REVOKED) {
      throw new ConflictException("This email already belongs to an invited or active platform operator.");
    }

    const redirectTo = this.platformConsoleRedirect();
    const authUser = await this.auth.invitePlatformOperatorByEmail(email, redirectTo);
    const invitedAt = new Date();

    return this.prisma.$transaction(async (transaction) => {
      const operator = existing
        ? await transaction.platformOperator.update({
            where: { id: existing.id },
            data: {
              authUserId: authUser.id,
              role,
              status: PlatformOperatorStatus.INVITED,
              invitedByAuthId: user.id,
              invitedAt,
              acceptedAt: null,
            },
            select: { id: true, email: true, role: true, status: true },
          })
        : await transaction.platformOperator.create({
            data: {
              authUserId: authUser.id,
              email,
              role,
              status: PlatformOperatorStatus.INVITED,
              invitedByAuthId: user.id,
              invitedAt,
            },
            select: { id: true, email: true, role: true, status: true },
          });
      await transaction.auditEvent.create({
        data: {
          actorAuthId: user.id,
          actorEmail: user.email,
          action: existing
            ? "platform.operator.invitation.resent"
            : "platform.operator.invited",
          entityType: "PLATFORM_OPERATOR",
          entityId: operator.id,
          details: { email, role },
        },
      });
      return operator;
    });
  }

  async updateRole(user: AuthenticatedUser, operatorId: string, role: PlatformOperatorRole) {
    return this.prisma.$transaction(async (transaction) => {
      const target = await transaction.platformOperator.findUnique({ where: { id: operatorId } });
      if (!target) throw new ConflictException("The platform operator no longer exists.");
      if (target.authUserId === user.id && role !== PlatformOperatorRole.SUPER_ADMIN) {
        throw new BadRequestException("You cannot remove your own super-admin role.");
      }
      if (
        target.status === PlatformOperatorStatus.ACTIVE &&
        target.role === PlatformOperatorRole.SUPER_ADMIN &&
        role !== PlatformOperatorRole.SUPER_ADMIN
      ) {
        await this.requireAnotherActiveSuperAdmin(transaction, target.id);
      }
      if (target.role === role) {
        return { id: target.id, email: target.email, role: target.role, status: target.status };
      }
      const updated = await transaction.platformOperator.update({
        where: { id: operatorId },
        data: { role },
        select: { id: true, email: true, role: true, status: true },
      });
      await transaction.auditEvent.create({
        data: {
          actorAuthId: user.id,
          actorEmail: user.email,
          action: "platform.operator.role.updated",
          entityType: "PLATFORM_OPERATOR",
          entityId: updated.id,
          details: { email: target.email, previousRole: target.role, role },
        },
      });
      return updated;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  async revoke(user: AuthenticatedUser, operatorId: string) {
    return this.prisma.$transaction(async (transaction) => {
      const target = await transaction.platformOperator.findUnique({ where: { id: operatorId } });
      if (!target) throw new ConflictException("The platform operator no longer exists.");
      if (target.authUserId === user.id) {
        throw new BadRequestException("You cannot revoke your own operator account.");
      }
      if (target.status === PlatformOperatorStatus.REVOKED) {
        return { id: target.id, status: target.status };
      }
      if (
        target.status === PlatformOperatorStatus.ACTIVE &&
        target.role === PlatformOperatorRole.SUPER_ADMIN
      ) {
        await this.requireAnotherActiveSuperAdmin(transaction, target.id);
      }
      const updated = await transaction.platformOperator.update({
        where: { id: operatorId },
        data: { status: PlatformOperatorStatus.REVOKED },
        select: { id: true, email: true, status: true },
      });
      await transaction.auditEvent.create({
        data: {
          actorAuthId: user.id,
          actorEmail: user.email,
          action: "platform.operator.revoked",
          entityType: "PLATFORM_OPERATOR",
          entityId: updated.id,
          details: { email: target.email, role: target.role },
        },
      });
      return updated;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  private async requireAnotherActiveSuperAdmin(
    transaction: Prisma.TransactionClient,
    excludedId: string,
  ) {
    const otherSuperAdmins = await transaction.platformOperator.count({
      where: {
        id: { not: excludedId },
        role: PlatformOperatorRole.SUPER_ADMIN,
        status: PlatformOperatorStatus.ACTIVE,
      },
    });
    if (otherSuperAdmins === 0) {
      throw new BadRequestException("The last active super-admin cannot be demoted or revoked.");
    }
  }

  private platformConsoleRedirect() {
    const configuredUrl = this.config.get<string>("PLATFORM_CONSOLE_URL")?.trim();
    if (!configuredUrl) {
      throw new ServiceUnavailableException(
        "PLATFORM_CONSOLE_URL must be configured before operator invitations can be sent.",
      );
    }
    try {
      const url = new URL(configuredUrl);
      if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error();
      return new URL("/?operator_invite=1", url).toString();
    } catch {
      throw new ServiceUnavailableException("PLATFORM_CONSOLE_URL must be a valid HTTP(S) URL.");
    }
  }
}
