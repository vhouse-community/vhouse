import { englishApiMessage } from "./api-messages";

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = "ApiError";
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const response = await fetch(`/api${path}`, { ...init, headers, cache: "no-store" });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    const fallback = "Could not reach the server. Try again.";
    throw new ApiError(response.status, englishApiMessage(payload?.message, fallback));
  }
  if (response.status === 204) return undefined as T;
  return response.json();
}
