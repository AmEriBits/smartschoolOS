import { afterEach, describe, expect, it, vi } from "vitest";
import type { ConfigService } from "@nestjs/config";
import type { PrismaService } from "../../apps/api/src/database/prisma.service";
import type { AuthenticatedUser } from "../../apps/api/src/auth/authenticated-user";
import type { SupabaseAuthService } from "../../apps/api/src/auth/supabase-auth.service";
import { SchoolApplicationService } from "../../apps/api/src/modules/schools/school-application.service";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("school application account recovery", () => {
  it("reattaches a pending application to a new verified account for the same email", async () => {
    const oldAuthId = "00000000-0000-4000-8000-000000000010";
    const newAuthId = "00000000-0000-4000-8000-000000000011";
    const applicationId = "00000000-0000-4000-8000-000000000012";
    const application = { id: applicationId, status: "PENDING_REVIEW" };
    const findFirst = vi.fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: applicationId, applicantAuthId: oldAuthId });
    const transaction = {
      profile: {
        findUnique: vi.fn().mockResolvedValue({
          id: "profile-id",
          authUserId: oldAuthId,
          _count: {
            organisationMemberships: 0,
            schoolMemberships: 0,
            studentProfiles: 0,
            guardianRelationships: 0,
          },
        }),
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      schoolApplication: {
        updateMany: vi.fn().mockResolvedValue({ count: 1 }),
        findFirst: vi.fn(),
      },
      auditEvent: { create: vi.fn().mockResolvedValue({}) },
    };
    const prisma = {
      schoolApplication: {
        findFirst,
        findUnique: vi.fn().mockResolvedValue(application),
      },
      $transaction: vi.fn((callback: (tx: typeof transaction) => Promise<unknown>) => callback(transaction)),
    };
    const service = new SchoolApplicationService(
      prisma as unknown as PrismaService,
      {} as unknown as SupabaseAuthService,
      {} as unknown as ConfigService,
    );
    const user: AuthenticatedUser = {
      id: newAuthId,
      email: "Applicant@example.test",
      emailConfirmedAt: new Date().toISOString(),
    };

    await expect(service.getLatestApplication(user)).resolves.toEqual(application);
    expect(transaction.schoolApplication.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      data: { applicantAuthId: newAuthId },
    }));
    expect(transaction.auditEvent.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        action: "school.application.account_recovered",
        entityId: applicationId,
      }),
    }));
  });

  it("does not recover an application by email until that email is verified", async () => {
    const findFirst = vi.fn().mockResolvedValue(null);
    const prisma = {
      schoolApplication: {
        findFirst,
        findUnique: vi.fn(),
      },
      $transaction: vi.fn(),
    };
    const service = new SchoolApplicationService(
      prisma as unknown as PrismaService,
      {} as unknown as SupabaseAuthService,
      {} as unknown as ConfigService,
    );

    await expect(service.getLatestApplication({
      id: "00000000-0000-4000-8000-000000000013",
      email: "applicant@example.test",
      emailConfirmedAt: null,
    })).resolves.toBeNull();
    expect(findFirst).toHaveBeenCalledTimes(1);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
