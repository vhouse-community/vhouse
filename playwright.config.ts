import { defineConfig, devices } from "@playwright/test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

if (!process.env.SHIPIR_TEST_DATABASE) {
  const testDirectory = mkdtempSync(join(tmpdir(), "shipir-e2e-"));
  writeFileSync(join(testDirectory, "shipir.db"), "");
  process.env.SHIPIR_TEST_DATABASE = `file:${join(testDirectory, "shipir.db")}`;
  process.on("exit", () => rmSync(testDirectory, { recursive: true, force: true }));
}

function configuredPort(value: string | undefined, fallback: number) {
  const port = Number(value ?? fallback);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new Error("Playwright server ports must be integers between 1024 and 65535.");
  }
  return port;
}

const webPort = configuredPort(process.env.SHIPIR_E2E_WEB_PORT, 4300);
const apiPort = configuredPort(process.env.SHIPIR_E2E_API_PORT, 4400);
const baseURL = `http://127.0.0.1:${webPort}`;
const apiURL = `http://127.0.0.1:${apiPort}`;

export default defineConfig({
  testDir: "./tests/browser",
  workers: 1,
  use: {
    baseURL, trace: "retain-on-failure",
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
      ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } : undefined,
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "npm run db:setup && npm run seed && npm exec -w @shipir/api -- tsx src/main.ts",
      url: `${apiURL}/health`,
      timeout: 120_000,
      env: {
        DATABASE_URL: process.env.SHIPIR_TEST_DATABASE,
        APP_ORIGIN: baseURL,
        COOKIE_SECURE: "false",
        PORT: String(apiPort),
      },
    },
    {
      command: `npm run dev -w @shipir/web -- --port ${webPort}`,
      url: baseURL,
      timeout: 120_000,
      env: { API_ORIGIN: apiURL, SHIPIR_DIST_DIR: webPort === 4300 ? ".next-e2e" : `.next-e2e-${webPort}` },
    },
  ],
});
