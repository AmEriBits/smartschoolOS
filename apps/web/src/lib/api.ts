export class ApiRequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = "ApiRequestError";
  }
}

export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api"
).replace(/\/+$/, "");

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });
  const text = await response.text();
  let payload: T | { message?: string | string[] };
  if (!text) {
    payload = (response.status === 204 ? {} : null) as T;
  } else {
    try {
      payload = JSON.parse(text) as T | { message?: string | string[] };
    } catch {
      throw new ApiRequestError(
        response.ok
          ? "The server returned an unreadable response. Please try again."
          : `The server request failed (${response.status}).`,
        response.status,
      );
    }
  }

  if (!response.ok) {
    const message =
      typeof payload === "object" && payload && "message" in payload
        ? payload.message
        : undefined;
    throw new ApiRequestError(
      Array.isArray(message)
        ? message.join(" ")
        : message || `The API request failed (${response.status}).`,
      response.status,
    );
  }

  return payload as T;
}
