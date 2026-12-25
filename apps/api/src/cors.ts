export const API_CORS_METHODS = ["GET", "POST", "PUT", "PATCH", "OPTIONS"] as const;

export function getAllowedCorsOrigins(env: Record<string, string | undefined>): string[] {
  const origins = [
    ...(env.WEB_ORIGIN ?? "http://localhost:3000,http://localhost:3002,http://localhost:3003").split(","),
    env.SCHOOL_PORTAL_ORIGIN ?? "",
  ];
  const platformConsoleUrl = env.PLATFORM_CONSOLE_URL?.trim();

  if (platformConsoleUrl) {
    try {
      const url = new URL(platformConsoleUrl);
      if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error();
      origins.push(url.origin);
    } catch {
      throw new Error("PLATFORM_CONSOLE_URL must be a valid HTTP(S) URL.");
    }
  }

  return origins
    .map((origin) => origin.trim())
    .filter((origin, index, allOrigins) => origin.length > 0 && allOrigins.indexOf(origin) === index);
}
