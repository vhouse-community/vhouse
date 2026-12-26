import "dotenv/config";
import { text } from "node:stream/consumers";
import { Database } from "./database";
import { queueRelease } from "./integrations";
import { parseReleaseLog } from "./release-notes";

/** Run by deploy/release.sh after a healthy release: `announce-release <sha> [previous-sha] < git-log`. */
async function main() {
  const [id, previousId] = process.argv.slice(2);
  if (![id, previousId || id].every((sha) => /^[0-9a-f]{40}$/.test(sha ?? ""))) throw new Error("Expected full commit SHAs.");
  const changes = parseReleaseLog(await text(process.stdin));
  const db = new Database();
  try {
    if (changes.length) await db.$transaction((tx) => queueRelease(tx, { id, previousId: previousId || null, changes }));
    console.log(`Release notes: ${changes.length} changes.`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
