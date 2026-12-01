import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const derive = promisify(scrypt);
const tokenPattern = /^[a-f0-9]{64}$/;
const saltPattern = /^[a-f0-9]{32}$/;
const passwordKeyPattern = /^[a-f0-9]{128}$/;
const dummyHash = `${"0".repeat(32)}:${"0".repeat(128)}`;

export const sessionCookie = "shipir_session";
export const visitorCookie = "shipir_visitor";
export const sessionDuration = 14 * 24 * 60 * 60 * 1000;
export const visitorDuration = 365 * 24 * 60 * 60 * 1000;

export function newToken() {
  return randomBytes(32).toString("hex");
}

export function readToken(value: unknown): string | undefined {
  return typeof value === "string" && tokenPattern.test(value) ? value : undefined;
}

export function tokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function cookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.COOKIE_SECURE === "true",
    sameSite: "lax" as const,
    path: "/",
  };
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const key = await derive(password, salt, 64) as Buffer;
  return `${salt}:${key.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string | null | undefined) {
  const [salt, expected] = (stored ?? dummyHash).split(":");
  if (!saltPattern.test(salt) || !passwordKeyPattern.test(expected)) return false;

  const key = await derive(password, salt, 64) as Buffer;
  return timingSafeEqual(key, Buffer.from(expected, "hex")) && Boolean(stored);
}
