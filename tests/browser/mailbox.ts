import { expect, type APIRequestContext } from "@playwright/test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export function verificationCode(email: string) {
  const file = fileURLToPath(process.env.VHOUSE_TEST_DATABASE!) + ".mail-" + encodeURIComponent(email);
  const code = readFileSync(file, "utf8").match(/\b\d{6}\b/)?.[0];
  if (!code) throw new Error("Missing code in test email");
  return code;
}

export async function register(request: APIRequestContext, account: { name: string; handle: string; email: string; password: string }) {
  expect((await request.post("/api/auth/register", { data: account })).status()).toBe(202);
  const data = { email: account.email, code: verificationCode(account.email) };
  expect((await request.post("/api/auth/register/verify", { data })).status()).toBe(200);
}
