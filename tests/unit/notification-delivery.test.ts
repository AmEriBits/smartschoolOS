import { afterEach, describe, expect, it, vi } from "vitest";
import { NotificationEmailService } from "../../apps/api/src/modules/schools/notification-email.service";

afterEach(() => vi.unstubAllGlobals());

describe("provider delivery reconciliation", () => {
  it("records the provider's latest event separately from send acceptance", async () => {
    const update = vi.fn().mockResolvedValue({});
    const db = { notificationEmail: { findMany: vi.fn().mockResolvedValue([{ id: "message", providerMessageId: "provider-id" }]), update } };
    const config = { get: (key: string) => key === "RESEND_API_KEY" ? "test-key" : undefined };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ last_event: "delivered" }), { status: 200 })));
    const service = new NotificationEmailService(db as never, config as never, { dispatch: vi.fn() } as never);
    expect(await service.reconcile()).toEqual({ configured: true, checked: 1 });
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "message" },
      data: expect.objectContaining({ deliveryStatus: "delivered" }) }));
  });
});
