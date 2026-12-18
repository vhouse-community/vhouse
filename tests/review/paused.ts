import { resolve } from "node:path";

// Start the same API on a free loopback port, with only new submissions disabled.
const { createApp } = require(resolve("src/app")) as typeof import("../../apps/api/src/app");
async function start() {
  const app = await createApp(false);
  await app.listen(0, "127.0.0.1");
  process.on("disconnect", () => void app.close());
  process.send!(await app.getUrl());
}
void start();
