import { DatabaseSync } from "node:sqlite";

// The server renders the first page before Playwright can intercept browser requests.
export function seedDirectoryTools(tools: { slug: string; name: string; website?: string; accessClaim?: string }[]) {
  const db = new DatabaseSync(new URL(process.env.VHOUSE_TEST_DATABASE!));
  const ids: string[] = [];
  try {
    const insert = db.prepare(`INSERT INTO "Tool"
      (id, slug, name, tagline, description, website, category, pricing, status, tags, sourceTags, taskPath, platforms, worksFromIran, updatedAt)
      VALUES (?, ?, ?, 'Fictional tool for testing', 'Plain text tool details', ?, 'cli', 'free', 'approved', '[]', '[]', '[]', '{}', ?, ?)`);
    for (const { slug, name, website, accessClaim } of tools) {
      const id = "test-" + slug;
      insert.run(id, slug, name, website ?? "https://example.test/" + slug, accessClaim ?? "unknown", new Date().toISOString());
      ids.push(id);
    }
  } catch (error) {
    cleanup();
    throw error;
  }
  function cleanup() {
    try {
      const remove = db.prepare('DELETE FROM "Tool" WHERE id = ?');
      for (const id of ids) remove.run(id);
    } finally { db.close(); }
  }
  return cleanup;
}
