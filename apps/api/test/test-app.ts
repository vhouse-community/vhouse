import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestContext } from "node:test";
import type { INestApplication } from "@nestjs/common";
import { createApp } from "../src/app";

export async function startTestApp(t: TestContext) {
  const directory = await mkdtemp(join(tmpdir(), "vhouse-api-"));
  let app: INestApplication | undefined;
  t.after(async () => {
    try {
      await app?.close();
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  const file = join(directory, "test.db");
  process.env.DATABASE_URL = `file:${file}`;
  process.env.APP_ORIGIN = "http://localhost:3000";
  await writeFile(file, "");
  execFileSync(process.execPath, [require.resolve("prisma/build/index.js"), "db", "push"], { stdio: "pipe" });

  app = await createApp(false);
  await app.listen(0, "127.0.0.1");
  return { app, base: await app.getUrl() };
}
