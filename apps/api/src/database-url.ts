import { resolve } from "node:path";

export function databaseUrl() {
  const url = process.env.DATABASE_URL ?? "file:./shipir.db";
  if (!url.startsWith("file:")) return url;

  // Preserve the Prisma 6 convention of resolving SQLite files from the schema directory.
  return `file:${resolve(__dirname, "../prisma", url.slice("file:".length))}`;
}
