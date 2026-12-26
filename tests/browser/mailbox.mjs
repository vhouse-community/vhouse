// Loaded only by the Playwright API process. Keep real registration and verification.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const original = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  if (String(input) !== "https://api.resend.com/emails") return original(input, init);
  const { to, text } = JSON.parse(init.body);
  if (!to[0].endsWith("@example.test")) throw new Error("Expected a fictional test address");
  writeFileSync(fileURLToPath(process.env.DATABASE_URL) + ".mail-" + encodeURIComponent(to[0]), text, { mode: 0o600 });
  return Response.json({ id: "local-message" });
};
