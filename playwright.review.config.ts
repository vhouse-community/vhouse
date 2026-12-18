import { defineConfig, devices } from "@playwright/test";
import { resolve } from "node:path";
import base from "./playwright.config";

if (!Array.isArray(base.webServer)) throw new Error("Expected API and web servers");
const [api, web] = base.webServer;
const adminURL = "http://127.0.0.1:4500";
const postgres = process.env.VHOUSE_REVIEW_POSTGRES;
if (!postgres && !process.env.VHOUSE_TEST_DATABASE?.startsWith("file:")) {
  throw new Error("Expected a temporary SQLite file for review tests.");
}
if (postgres) {
  const url = new URL(postgres);
  if (url.protocol !== "postgresql:" || url.hostname !== "127.0.0.1" ||
      !/^\/vhouse_review_[a-z0-9_]+$/.test(url.pathname) || url.search) {
    throw new Error("Use a disposable local vhouse_review_* PostgreSQL database.");
  }
}
const setup = postgres ? "npm run db:migrate && npm exec -- prisma generate" : "npm run db:setup";
const accounts = resolve("tests/review/accounts.ts");

export default defineConfig({
  ...base,
  testDir: "./tests/review",
  timeout: 100_000,
  expect: { timeout: 15_000 },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
  ],
  webServer: [
    {
      ...api,
      cwd: resolve(process.env.VHOUSE_REVIEW_API_DIR || "apps/api"),
      command: `${setup} && npm run seed && npm exec -- tsx "${accounts}" && npm exec -- tsx src/main.ts`,
      env: {
        ...api.env, ADMIN_ORIGIN: adminURL, NODE_ENV: "test",
        DATABASE_URL: postgres || process.env.VHOUSE_TEST_DATABASE!,
      },
    },
    web,
    {
      command: "npm --prefix apps/admin run dev -- --host 127.0.0.1 --port 4500",
      url: adminURL,
      env: { API_ORIGIN: web.env!.API_ORIGIN, VITE_API_URL: "/api", VITE_BASE_PATH: "/" },
    },
  ],
});
