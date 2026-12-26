import { afterEach, describe, expect, it, vi } from "vitest";
import { apiRequest } from "../../apps/web/src/lib/api";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("apiRequest", () => {
  it("returns parsed JSON for successful responses", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    ));

    await expect(apiRequest<{ ok: boolean }>("/test")).resolves.toEqual({ ok: true });
  });

  it("supports successful empty responses", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 204 })));

    await expect(apiRequest<{ ok?: boolean }>("/test")).resolves.toEqual({});
  });

  it("returns null for successful responses with no representation", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 200 })));

    await expect(apiRequest<null>("/test")).resolves.toBeNull();
  });

  it("returns a readable API error message", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ message: "School not found." }), {
        status: 404,
        headers: { "Content-Type": "application/json" },
      }),
    ));

    await expect(apiRequest("/test")).rejects.toThrow("School not found.");
  });

  it("preserves HTTP status codes on API errors", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ message: "The Supabase access token is invalid or expired." }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      }),
    ));

    await expect(apiRequest("/test")).rejects.toMatchObject({
      status: 401,
      message: "The Supabase access token is invalid or expired.",
    });
  });

  it("does not expose JSON parsing syntax errors", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      new Response("<html>server unavailable</html>", { status: 200 }),
    ));

    await expect(apiRequest("/test")).rejects.toThrow("unreadable response");
  });
});
