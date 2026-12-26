import { describe, expect, it, vi } from "vitest";
import { TeacherPlacementsService } from "../../apps/api/src/modules/schools/teacher-placements.service";

vi.mock("../../apps/api/src/modules/schools/authorize-school-admin", () => ({
  authorizeSchoolAdmin: vi.fn().mockResolvedValue({ id: "school", organisationId: "org" }),
}));

describe("teacher placement review", () => {
  it("does not create an assignment for an unavailable request", async () => {
    const create = vi.fn();
    const tx = { teacherPlacement: { findFirst: vi.fn().mockResolvedValue(null) }, teacherAssignment: { create } };
    const prisma = { $transaction: (fn: (client: typeof tx) => unknown) => fn(tx) };
    const service = new TeacherPlacementsService(prisma as never);
    await expect(service.review("school", { id: "user" } as never, "placement", true, "Approved")).rejects.toThrow();
    expect(create).not.toHaveBeenCalled();
  });

  it("rejects an unbounded temporary placement before creating records", async () => {
    const prisma = {
      organisation: { findUnique: vi.fn().mockResolvedValue({ id: "org" }) },
      organisationMembership: { findFirst: vi.fn().mockResolvedValue({ id: "member" }) },
      $transaction: vi.fn(),
    };
    const service = new TeacherPlacementsService(prisma as never);
    await expect(service.create("org", { id: "user", email: "user@example.com", emailConfirmedAt: "2026-01-01" } as never, {
      teacherId: "teacher", offeringId: "offering", startsAt: "2099-01-01", kind: "TEMPORARY", reason: "Temporary cover",
    })).rejects.toThrow();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
