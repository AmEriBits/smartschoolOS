import { describe, expect, it } from "vitest";
import { API_CORS_METHODS, getAllowedCorsOrigins } from "../../apps/api/src/cors";

describe("API CORS configuration", () => {
  it("allows the configured platform console URL origin", () => {
    expect(getAllowedCorsOrigins({
      WEB_ORIGIN: "https://smartschool-os-chi.vercel.app",
      SCHOOL_PORTAL_ORIGIN: "https://school-portal.example.test",
      PLATFORM_CONSOLE_URL: "https://smartschools-admin-console.vercel.app/?operator_invite=1",
    })).toEqual([
      "https://smartschool-os-chi.vercel.app",
      "https://school-portal.example.test",
      "https://smartschools-admin-console.vercel.app",
    ]);
  });

  it("deduplicates origins and supports the methods used by platform actions", () => {
    expect(getAllowedCorsOrigins({
      WEB_ORIGIN: "https://smartschools.example.test, https://smartschools.example.test",
      PLATFORM_CONSOLE_URL: "https://smartschools.example.test",
    })).toEqual(["https://smartschools.example.test"]);
    expect(API_CORS_METHODS).toContain("PUT");
    expect(API_CORS_METHODS).toContain("PATCH");
  });

  it("rejects invalid platform console URLs", () => {
    expect(() => getAllowedCorsOrigins({
      PLATFORM_CONSOLE_URL: "javascript:alert(1)",
    })).toThrow("PLATFORM_CONSOLE_URL must be a valid HTTP(S) URL.");
  });
});
