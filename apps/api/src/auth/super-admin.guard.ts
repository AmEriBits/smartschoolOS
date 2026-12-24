import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from "@nestjs/common";
import type { AuthenticatedRequest } from "./authenticated-request";
import { PrismaService } from "../database/prisma.service";

@Injectable()
export class SuperAdminGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const operator = await this.prisma.platformOperator.findUnique({
      where: { authUserId: request.user.id },
      select: { role: true, status: true },
    });

    if (operator?.role !== "SUPER_ADMIN" || operator.status !== "ACTIVE") {
      throw new ForbiddenException("Only an active platform super-admin can manage operator accounts.");
    }

    return true;
  }
}
