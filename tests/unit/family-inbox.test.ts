import { describe, expect, it, vi } from "vitest";
import { FamilyInboxService } from "../../apps/api/src/modules/school-setup/family-inbox.service";

describe("family inbox", () => {
  it("returns an empty inbox when no communication-enabled links exist", async () => {
    const prisma = { schoolMembership: { findMany: vi.fn().mockResolvedValue([
      { schoolId: "school", guardianRelationships: [{ schoolId: "school", studentId: "student", permissions: { communication: false } }] },
    ]) } };
    const service = new FamilyInboxService(prisma as never);
    await expect(service.list({ id: "guardian", emailConfirmedAt: "2026-01-01" } as never))
      .resolves.toEqual({ messages: [], nextCursor: null, unread: 0 });
  });

  it("rejects a message response when there is no linked child", async () => {
    const tx = { schoolMembership: { findMany: vi.fn().mockResolvedValue([]) } };
    const prisma = { $transaction: (fn: (client: typeof tx) => unknown) => fn(tx) };
    const service = new FamilyInboxService(prisma as never);
    await expect(service.respond({ id: "guardian", emailConfirmedAt: "2026-01-01" } as never, "message", "acknowledge")).rejects.toThrow();
  });
});
