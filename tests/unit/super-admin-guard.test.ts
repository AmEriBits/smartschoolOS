import { describe, expect, it, vi } from "vitest";
import type { ExecutionContext } from "@nestjs/common";
import { PrismaService } from "../../apps/api/src/database/prisma.service";
import { SuperAdminGuard } from "../../apps/api/src/auth/super-admin.guard";

function createGuard(role: string, status: string) {
  const prisma = Object.assign(Object.create(PrismaService.prototype), {
    platformOperator: {
      findUnique: vi.fn().mockResolvedValue({ role, status }),
    },
  }) as PrismaService;
  return new SuperAdminGuard(prisma);
}

function createContext() {
  return {
    switchToHttp: () => ({
      getRequest: () => ({ user: { id: "operator-user-id" } }),
    }),
  } as ExecutionContext;
}

describe("SuperAdminGuard", () => {
  it("allows only active super-admins to manage operator accounts", async () => {
    const guard = createGuard("SUPER_ADMIN", "ACTIVE");
    await expect(guard.canActivate(createContext())).resolves.toBe(true);

    await expect(createGuard("OPERATOR", "ACTIVE").canActivate(createContext()))
      .rejects.toThrow("Only an active platform super-admin can manage operator accounts.");
    await expect(createGuard("SUPER_ADMIN", "REVOKED").canActivate(createContext()))
      .rejects.toThrow("Only an active platform super-admin can manage operator accounts.");
  });
});
