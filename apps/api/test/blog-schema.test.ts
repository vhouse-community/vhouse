import "reflect-metadata";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { createApp } from "../src/app";
import { Database } from "../src/database";
import { registerAccount, verificationMailbox } from "./auth-helpers";

const apiRoot = resolve(__dirname, "..");
const prismaBin = require.resolve("prisma/build/index.js");

function prismaPushSqlite(databaseUrl: string) {
  execFileSync(process.execPath, [prismaBin, "db", "push", "--schema", "prisma/schema.prisma"], {
    cwd: apiRoot,
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: "pipe",
  });
}

async function withSqlite<T>(
  databaseUrl: string,
  fn: (conn: Awaited<ReturnType<PrismaBetterSqlite3["connect"]>>) => Promise<T>,
) {
  const conn = await new PrismaBetterSqlite3({ url: databaseUrl }, { timestampFormat: "unixepoch-ms" }).connect();
  try {
    return await fn(conn);
  } finally {
    await conn.dispose();
  }
}

async function sqliteIndexes(databaseUrl: string, tableName: string): Promise<string[][]> {
  return withSqlite(databaseUrl, async (conn) => {
    const list = await conn.queryRaw({
      sql: `PRAGMA index_list("${tableName}")`,
      args: [],
      argTypes: [],
    });
    const nameIdx = list.columnNames.indexOf("name");
    const result: string[][] = [];
    for (const row of list.rows) {
      const indexName = String(row[nameIdx]);
      const info = await conn.queryRaw({
        sql: `PRAGMA index_info("${indexName}")`,
        args: [],
        argTypes: [],
      });
      const colNameIdx = info.columnNames.indexOf("name");
      result.push(info.rows.map((colRow) => String(colRow[colNameIdx])));
    }
    return result;
  });
}

function hasIndexColumns(indexes: string[][], expected: string[]) {
  return indexes.some(
    (columns) => columns.length === expected.length && columns.every((name, idx) => name === expected[idx]),
  );
}

function extractModelBlock(schema: string, modelName: string): string {
  const match = schema.match(new RegExp(`model ${modelName} \\{[\\s\\S]*?\\n\\}`));
  assert.ok(match, `Model ${modelName} not found`);
  return match[0].replace(/\r\n/g, "\n").trim();
}

test("BlogSubmission schema, indexes, FK semantics, and fresh-install privacy", { timeout: 120000 }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "vhouse-blog-schema-fresh-"));
  let app: Awaited<ReturnType<typeof createApp>> | undefined;
  t.after(async () => {
    await app?.close();
    await rm(dir, { recursive: true, force: true });
  });

  const dbPath = join(dir, "fresh.db");
  const dbUrl = `file:${dbPath}`;
  process.env.DATABASE_URL = dbUrl;
  process.env.APP_ORIGIN = "http://localhost:3000";
  process.env.ADMIN_ORIGIN = "http://localhost:3002";
  process.env.NODE_ENV = "test";
  process.env.COMMUNITY_ADMIN_HANDLES = "schema-admin";

  await writeFile(dbPath, "");
  prismaPushSqlite(dbUrl);

  app = await createApp(false);
  await app.listen(0, "127.0.0.1");
  const base = await app.getUrl();
  const db = app.get(Database);

  async function request(path: string, method = "GET", body?: unknown, cookie = "") {
    return fetch(`${base}${path}`, {
      method,
      headers: {
        Host: "localhost:3000",
        "Content-Type": "application/json",
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  const mailbox = verificationMailbox(t);
  const register = (handle: string) =>
    registerAccount(mailbox, (path, body) => request(path, "POST", body), {
      handle,
      email: `${handle}@example.test`,
      name: handle,
      password: "test-password-123",
    });

  const adminCookie = await register("schema-admin");
  await register("schema-author");
  await register("schema-reviewer");

  const author = await db.user.findUniqueOrThrow({ where: { handle: "schema-author" } });
  const reviewer = await db.user.findUniqueOrThrow({ where: { handle: "schema-reviewer" } });

  await t.test("Article and BlogSubmission define expected indexes and defaults", async () => {
    const articleIndexes = await sqliteIndexes(dbUrl, "Article");
    assert.ok(hasIndexColumns(articleIndexes, ["kind", "published", "createdAt"]));
    assert.ok(hasIndexColumns(articleIndexes, ["kind", "published", "publishedAt", "id"]));

    const submissionIndexes = await sqliteIndexes(dbUrl, "BlogSubmission");
    assert.ok(hasIndexColumns(submissionIndexes, ["authorId", "updatedAt", "id"]));
    assert.ok(hasIndexColumns(submissionIndexes, ["status", "submittedAt", "id"]));
    assert.ok(hasIndexColumns(submissionIndexes, ["articleId", "status"]));
    assert.ok(hasIndexColumns(submissionIndexes, ["reviewerId"]));

    const blankDraft = await db.blogSubmission.create({
      data: { authorId: author.id },
    });
    assert.equal(blankDraft.articleId, null);
    assert.equal(blankDraft.baseVersion, 0);
    assert.equal(blankDraft.revision, 1);
    assert.equal(blankDraft.status, "draft");
    assert.equal(blankDraft.title, "");
    assert.equal(blankDraft.summary, "");
    assert.equal(blankDraft.body, "");
    assert.equal(blankDraft.proposedSlug, "");
    assert.equal(blankDraft.projectSlug, "");
    assert.equal(blankDraft.submittedAt, null);
    assert.equal(blankDraft.reviewerId, null);
    assert.equal(blankDraft.decidedAt, null);
    assert.equal(blankDraft.decisionReason, null);

    const article = await db.article.create({
      data: {
        slug: "fresh-blog-post",
        title: "Fresh post",
        summary: "Summary for a newly created article.",
        body: "Valid **Markdown** body.",
        kind: "blog",
        authorId: author.id,
      },
    });
    assert.equal(article.contentVersion, 0);
    assert.equal(article.publishedAt, null);
  });

  await t.test("private BlogSubmission drafts never leak into public endpoints or digests", async () => {
    await db.blogSubmission.create({
      data: {
        authorId: author.id,
        status: "pending",
        title: "Secret unpublished draft title",
        summary: "Private summary that must stay hidden.",
        body: "Private body text.",
        proposedSlug: "secret-private-draft",
        submittedAt: new Date(),
      },
    });

    for (const path of ["/hub/articles", "/hub/articles?kind=blog"]) {
      const listRes = await request(path);
      assert.equal(listRes.status, 200);
      const listText = await listRes.text();
      assert.doesNotMatch(listText, /Secret unpublished draft title/);
      assert.doesNotMatch(listText, /secret-private-draft/);
    }

    assert.equal((await request("/hub/articles/secret-private-draft")).status, 404);
    assert.equal((await request("/hub/articles/secret-private-draft", "GET", undefined, adminCookie)).status, 404);

    const digestRes = await request("/hub/admin/newsletter", "POST", undefined, adminCookie);
    assert.equal(digestRes.status, 201);
    const digest = (await digestRes.json()) as { body: string };
    assert.doesNotMatch(digest.body, /Secret unpublished draft title/);
    assert.doesNotMatch(digest.body, /secret-private-draft/);
  });

  await t.test("FK rules preserve snapshots on reviewer deletion, hide internal fields publicly, and cascade on article/author delete", async () => {
    const liveArticle = await db.article.create({
      data: {
        slug: "cascade-target-blog",
        title: "Cascade target",
        summary: "Summary for cascade target article.",
        body: "Published Markdown content.",
        kind: "blog",
        published: true,
        publishedAt: new Date("2026-12-10T10:00:00.000Z"),
        contentVersion: 2,
        authorId: author.id,
      },
    });

    const decidedAt = new Date("2026-12-11T12:00:00.000Z");
    const reviewedRevision = await db.blogSubmission.create({
      data: {
        authorId: author.id,
        articleId: liveArticle.id,
        baseVersion: liveArticle.contentVersion,
        revision: 3,
        status: "rejected",
        title: "Revision title",
        summary: "Revision summary text.",
        body: "Private rejected revision body.",
        submittedAt: new Date("2026-12-11T11:00:00.000Z"),
        reviewerId: reviewer.id,
        decidedAt,
        decisionReason: "Needs clearer examples.",
      },
    });

    // Public detail and list return only public live fields (never submissions, feedback, contentVersion, or authorId).
    const detailRes = await request("/hub/articles/cascade-target-blog");
    assert.equal(detailRes.status, 200);
    const detailJson = (await detailRes.json()) as Record<string, unknown>;
    assert.equal(detailJson.body, "Published Markdown content.");
    assert.equal("submissions" in detailJson, false);
    assert.equal("decisionReason" in detailJson, false);
    assert.equal("contentVersion" in detailJson, false);
    assert.equal("authorId" in detailJson, false);
    assert.doesNotMatch(JSON.stringify(detailJson), /Private rejected revision body|Needs clearer examples/);

    const listAllText = await (await request("/hub/articles")).text();
    assert.doesNotMatch(listAllText, /Private rejected revision body|Needs clearer examples|contentVersion/);

    // Deleting reviewer clears reviewerId while preserving the author's snapshot and decision metadata.
    await db.user.delete({ where: { id: reviewer.id } });
    const afterReviewerDelete = await db.blogSubmission.findUniqueOrThrow({ where: { id: reviewedRevision.id } });
    assert.equal(afterReviewerDelete.reviewerId, null);
    assert.equal(afterReviewerDelete.status, "rejected");
    assert.equal(afterReviewerDelete.decisionReason, "Needs clearer examples.");
    assert.equal(afterReviewerDelete.decidedAt?.toISOString(), decidedAt.toISOString());
    assert.equal(afterReviewerDelete.articleId, liveArticle.id);

    // Deleting the linked Article cascades removal of linked revisions (never turns a revision into a new draft).
    await db.article.delete({ where: { id: liveArticle.id } });
    assert.equal(await db.blogSubmission.findUnique({ where: { id: reviewedRevision.id } }), null);

    // Deleting the author cascades removal of their remaining submissions.
    const authorDraft = await db.blogSubmission.create({
      data: { authorId: author.id, title: "Author owned draft" },
    });
    await db.user.delete({ where: { id: author.id } });
    assert.equal(await db.blogSubmission.findUnique({ where: { id: authorDraft.id } }), null);
  });
});

test("Upgrading pre-2.1 Article data preserves published, draft, locked, legacy, and non-blog rows", { timeout: 120000 }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "vhouse-blog-schema-upgrade-"));
  let app: Awaited<ReturnType<typeof createApp>> | undefined;
  t.after(async () => {
    await app?.close();
    await rm(dir, { recursive: true, force: true });
  });

  const dbPath = join(dir, "upgrade.db");
  const dbUrl = `file:${dbPath}`;
  process.env.DATABASE_URL = dbUrl;
  process.env.APP_ORIGIN = "http://localhost:3000";
  process.env.ADMIN_ORIGIN = "http://localhost:3002";
  process.env.NODE_ENV = "test";
  process.env.COMMUNITY_ADMIN_HANDLES = "upgrade-admin";

  const publishedCreatedAt = Date.parse("2026-11-01T09:00:00.000Z");
  const draftCreatedAt = Date.parse("2026-11-02T09:00:00.000Z");
  const lockedCreatedAt = Date.parse("2026-11-03T09:00:00.000Z");
  const legacyCreatedAt = Date.parse("2026-11-04T09:00:00.000Z");
  const storyCreatedAt = Date.parse("2026-11-05T09:00:00.000Z");
  const guideCreatedAt = Date.parse("2026-11-06T09:00:00.000Z");
  const legacyHtmlBody = `<iframe src="https://example.org/embed"></iframe>\n\nLegacy **content** with <b>HTML</b>`;

  await writeFile(dbPath, "");

  // Seed an authentic pre-2.1 SQLite database containing User + Article without contentVersion/publishedAt/BlogSubmission.
  await withSqlite(dbUrl, async (conn) => {
    await conn.executeScript(`
      CREATE TABLE "User" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "email" TEXT NOT NULL,
        "handle" TEXT NOT NULL,
        "name" TEXT NOT NULL,
        "bio" TEXT NOT NULL DEFAULT '',
        "skills" TEXT NOT NULL DEFAULT '',
        "lookingFor" TEXT NOT NULL DEFAULT '',
        "availability" TEXT NOT NULL DEFAULT 'not_looking',
        "socialLinks" JSONB NOT NULL DEFAULT '{}',
        "contactUrl" TEXT NOT NULL DEFAULT '',
        "aiStack" JSONB NOT NULL DEFAULT [],
        "avatarMimeType" TEXT,
        "avatarData" BLOB,
        "passwordHash" TEXT,
        "emailVerifiedAt" DATETIME,
        "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
      CREATE UNIQUE INDEX "User_handle_key" ON "User"("handle");
      CREATE TABLE "Article" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "slug" TEXT NOT NULL,
        "title" TEXT NOT NULL,
        "summary" TEXT NOT NULL,
        "body" TEXT NOT NULL,
        "kind" TEXT NOT NULL,
        "premium" BOOLEAN NOT NULL DEFAULT false,
        "featured" BOOLEAN NOT NULL DEFAULT false,
        "published" BOOLEAN NOT NULL DEFAULT false,
        "audioUrl" TEXT NOT NULL DEFAULT '',
        "projectSlug" TEXT NOT NULL DEFAULT '',
        "authorId" TEXT NOT NULL,
        "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" DATETIME NOT NULL,
        CONSTRAINT "Article_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
      );
      CREATE UNIQUE INDEX "Article_slug_key" ON "Article"("slug");
      CREATE INDEX "Article_kind_published_createdAt_idx" ON "Article"("kind", "published", "createdAt");
    `);

    await conn.executeRaw({
      sql: `INSERT INTO "User" ("id", "email", "handle", "name", "socialLinks", "aiStack", "createdAt") VALUES (?, ?, ?, ?, ?, ?, ?)`,
      args: ["user-legacy-author", "legacy-author@example.test", "legacy-author", "نویسندهٔ قدیمی", "{}", "[]", publishedCreatedAt],
      argTypes: [
        { scalarType: "string", arity: "scalar" },
        { scalarType: "string", arity: "scalar" },
        { scalarType: "string", arity: "scalar" },
        { scalarType: "string", arity: "scalar" },
        { scalarType: "string", arity: "scalar" },
        { scalarType: "string", arity: "scalar" },
        { scalarType: "int", arity: "scalar" },
      ],
    });

    const rows: Array<Array<string | number>> = [
      [
        "art-published", "existing-published-blog", "Published blog", "Published blog summary.",
        "## تیتر\n\nمتن منتشرشدهٔ قبلی.", "blog", 0, 1, 1,
        "https://example.org/pub.mp3", "hamnevesht", "user-legacy-author", publishedCreatedAt, publishedCreatedAt,
      ],
      [
        "art-draft", "existing-draft-blog", "Draft blog", "Draft blog summary.",
        "Unpublished private draft body.", "blog", 0, 0, 0,
        "", "", "user-legacy-author", draftCreatedAt, draftCreatedAt,
      ],
      [
        "art-locked", "existing-plus-blog", "Plus blog", "Locked Plus blog summary.",
        "Exclusive Plus Markdown body.", "blog", 1, 0, 1,
        "https://example.org/plus.mp3", "", "user-legacy-author", lockedCreatedAt, lockedCreatedAt,
      ],
      [
        "art-legacy", "existing-legacy-html-blog", "Legacy HTML blog", "Legacy unsupported body summary.",
        legacyHtmlBody, "blog", 0, 0, 1,
        "", "", "user-legacy-author", legacyCreatedAt, legacyCreatedAt,
      ],
      [
        "art-story", "existing-founder-story", "Founder story", "Non-blog story summary.",
        "Plain story body with <b>tags</b>.", "story", 0, 1, 1,
        "", "", "user-legacy-author", storyCreatedAt, storyCreatedAt,
      ],
      [
        "art-guide", "existing-draft-guide", "Draft guide", "Unpublished non-blog guide.",
        "Draft guide body.", "guide", 0, 0, 0,
        "", "", "user-legacy-author", guideCreatedAt, guideCreatedAt,
      ],
    ];

    const insertArgTypes = [
      { scalarType: "string", arity: "scalar" },
      { scalarType: "string", arity: "scalar" },
      { scalarType: "string", arity: "scalar" },
      { scalarType: "string", arity: "scalar" },
      { scalarType: "string", arity: "scalar" },
      { scalarType: "string", arity: "scalar" },
      { scalarType: "int", arity: "scalar" },
      { scalarType: "int", arity: "scalar" },
      { scalarType: "int", arity: "scalar" },
      { scalarType: "string", arity: "scalar" },
      { scalarType: "string", arity: "scalar" },
      { scalarType: "string", arity: "scalar" },
      { scalarType: "int", arity: "scalar" },
      { scalarType: "int", arity: "scalar" },
    ] as const;

    for (const args of rows) {
      await conn.executeRaw({
        sql: `INSERT INTO "Article" (
          "id", "slug", "title", "summary", "body", "kind", "premium", "featured", "published",
          "audioUrl", "projectSlug", "authorId", "createdAt", "updatedAt"
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args,
        argTypes: [...insertArgTypes],
      });
    }
  });

  // Upgrade the existing SQLite database to the new schema.
  prismaPushSqlite(dbUrl);

  // Verify default post-push values before backfill, then run backfill and verify idempotency.
  const customPublishedAt = Date.parse("2026-11-15T12:00:00.000Z");
  await withSqlite(dbUrl, async (conn) => {
    const beforeBackfill = await conn.queryRaw({
      sql: `SELECT "id", "contentVersion", "publishedAt" FROM "Article" ORDER BY "id"`,
      args: [],
      argTypes: [],
    });
    assert.equal(beforeBackfill.rows.length, 6);
    for (const row of beforeBackfill.rows) {
      assert.equal(row[1], 0);
      assert.equal(row[2], null);
    }

    const backfillSql = `UPDATE "Article" SET "publishedAt" = "createdAt" WHERE "published" = 1 AND "publishedAt" IS NULL;`;
    await conn.executeScript(backfillSql);

    // Backfill must be idempotent and never overwrite an explicit publishedAt value.
    await conn.executeRaw({
      sql: `UPDATE "Article" SET "publishedAt" = ? WHERE "id" = 'art-story'`,
      args: [customPublishedAt],
      argTypes: [{ scalarType: "int", arity: "scalar" }],
    });
    await conn.executeScript(backfillSql);
  });

  app = await createApp(false);
  await app.listen(0, "127.0.0.1");
  const base = await app.getUrl();
  const db = app.get(Database);

  async function request(path: string, method = "GET", body?: unknown, cookie = "") {
    return fetch(`${base}${path}`, {
      method,
      headers: {
        Host: "localhost:3000",
        "Content-Type": "application/json",
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  const mailbox = verificationMailbox(t);
  const register = (handle: string) =>
    registerAccount(mailbox, (path, body) => request(path, "POST", body), {
      handle,
      email: `${handle}@example.test`,
      name: handle,
      password: "test-password-123",
    });

  const adminCookie = await register("upgrade-admin");
  const memberCookie = await register("upgrade-member");

  // No fabricated reviewer records or submissions are created during upgrade.
  assert.equal(await db.blogSubmission.count(), 0);

  // Verify every preserved row, flag, author, URL slug, contentVersion, and backfilled publishedAt.
  const published = await db.article.findUniqueOrThrow({ where: { slug: "existing-published-blog" } });
  assert.equal(published.id, "art-published");
  assert.equal(published.authorId, "user-legacy-author");
  assert.equal(published.featured, true);
  assert.equal(published.premium, false);
  assert.equal(published.published, true);
  assert.equal(published.audioUrl, "https://example.org/pub.mp3");
  assert.equal(published.projectSlug, "hamnevesht");
  assert.equal(published.contentVersion, 0);
  assert.equal(published.publishedAt?.getTime(), publishedCreatedAt);

  const draft = await db.article.findUniqueOrThrow({ where: { slug: "existing-draft-blog" } });
  assert.equal(draft.published, false);
  assert.equal(draft.contentVersion, 0);
  assert.equal(draft.publishedAt, null);

  const locked = await db.article.findUniqueOrThrow({ where: { slug: "existing-plus-blog" } });
  assert.equal(locked.premium, true);
  assert.equal(locked.published, true);
  assert.equal(locked.publishedAt?.getTime(), lockedCreatedAt);

  const legacy = await db.article.findUniqueOrThrow({ where: { slug: "existing-legacy-html-blog" } });
  assert.equal(legacy.body, legacyHtmlBody);
  assert.equal(legacy.publishedAt?.getTime(), legacyCreatedAt);

  const story = await db.article.findUniqueOrThrow({ where: { slug: "existing-founder-story" } });
  assert.equal(story.kind, "story");
  assert.equal(story.publishedAt?.getTime(), customPublishedAt);

  const guide = await db.article.findUniqueOrThrow({ where: { slug: "existing-draft-guide" } });
  assert.equal(guide.published, false);
  assert.equal(guide.publishedAt, null);

  // Verify public read, Plus redaction, legacy non-rewriting, draft privacy, and non-blog behavior.
  const pubRead = await request("/hub/articles/existing-published-blog");
  assert.equal(pubRead.status, 200);
  const pubJson = (await pubRead.json()) as Record<string, unknown>;
  assert.equal(pubJson.body, "## تیتر\n\nمتن منتشرشدهٔ قبلی.");
  assert.equal("contentVersion" in pubJson, false);
  assert.equal("authorId" in pubJson, false);

  const legacyRead = await request("/hub/articles/existing-legacy-html-blog");
  assert.equal(legacyRead.status, 200);
  assert.equal((await legacyRead.json()).body, legacyHtmlBody);

  const storyRead = await request("/hub/articles/existing-founder-story");
  assert.equal(storyRead.status, 200);
  assert.equal((await storyRead.json()).body, "Plain story body with <b>tags</b>.");

  for (const cookie of ["", memberCookie]) {
    assert.equal((await request("/hub/articles/existing-draft-blog", "GET", undefined, cookie)).status, 404);
    assert.equal((await request("/hub/articles/existing-draft-guide", "GET", undefined, cookie)).status, 404);

    const lockedRes = await request("/hub/articles/existing-plus-blog", "GET", undefined, cookie);
    assert.equal(lockedRes.status, 200);
    const lockedJson = (await lockedRes.json()) as { locked: boolean; body: string; audioUrl: string };
    assert.equal(lockedJson.locked, true);
    assert.equal(lockedJson.body, "");
    assert.equal(lockedJson.audioUrl, "");
  }

  // Admin can still inspect private drafts and locked Plus content.
  assert.equal((await request("/hub/articles/existing-draft-blog", "GET", undefined, adminCookie)).status, 200);
  const adminLocked = (await (await request("/hub/articles/existing-plus-blog", "GET", undefined, adminCookie)).json()) as {
    locked: boolean;
    body: string;
    audioUrl: string;
  };
  assert.equal(adminLocked.locked, false);
  assert.equal(adminLocked.body, "Exclusive Plus Markdown body.");
  assert.equal(adminLocked.audioUrl, "https://example.org/plus.mp3");
});

test("SQLite/PostgreSQL Prisma schemas and PostgreSQL migration stay in parity", async () => {
  // Validate PostgreSQL schema directly (CI pretest only runs prisma generate on SQLite).
  execFileSync(process.execPath, [prismaBin, "validate", "--schema", "prisma/schema.postgresql.prisma"], {
    cwd: apiRoot,
    env: { ...process.env, DATABASE_URL: "postgresql://vhouse:vhouse@127.0.0.1:5432/vhouse" },
    stdio: "pipe",
  });

  const [sqliteSchema, pgSchema, migrationSql, imageMigrationSql] = await Promise.all([
    readFile(join(apiRoot, "prisma", "schema.prisma"), "utf8"),
    readFile(join(apiRoot, "prisma", "schema.postgresql.prisma"), "utf8"),
    readFile(join(apiRoot, "prisma", "migrations", "20261216000000_blog_submissions", "migration.sql"), "utf8"),
    readFile(join(apiRoot, "prisma", "migrations", "20261218000000_blog_images", "migration.sql"), "utf8"),
  ]);

  // Full Article and BlogSubmission model blocks must match verbatim across SQLite and PostgreSQL.
  assert.equal(extractModelBlock(sqliteSchema, "Article"), extractModelBlock(pgSchema, "Article"));
  assert.equal(extractModelBlock(sqliteSchema, "BlogSubmission"), extractModelBlock(pgSchema, "BlogSubmission"));
  assert.equal(extractModelBlock(sqliteSchema, "BlogImage"), extractModelBlock(pgSchema, "BlogImage"));
  assert.equal(extractModelBlock(sqliteSchema, "BlogImageReference"), extractModelBlock(pgSchema, "BlogImageReference"));

  for (const [label, schema] of [
    ["schema.prisma", sqliteSchema],
    ["schema.postgresql.prisma", pgSchema],
  ] as const) {
    assert.match(schema, /blogSubmissions\s+BlogSubmission\[\]\s+@relation\("BlogSubmissionAuthor"\)/, `${label}: User author relation`);
    assert.match(schema, /reviewedBlogSubmissions\s+BlogSubmission\[\]\s+@relation\("BlogSubmissionReviewer"\)/, `${label}: User reviewer relation`);
    assert.match(schema, /blogImages\s+BlogImage\[\]/, `${label}: User image ownership relation`);
    assert.match(schema, /imageReferences\s+BlogImageReference\[\]/, `${label}: content image reference relation`);
  }

  // Verify PostgreSQL migration SQL columns, defaults, backfill, indexes, and foreign-key actions.
  assert.match(migrationSql, /ALTER TABLE "Article"[\s\S]*"contentVersion" INTEGER NOT NULL DEFAULT 0/);
  assert.match(migrationSql, /ALTER TABLE "Article"[\s\S]*"publishedAt" TIMESTAMP\(3\)/);
  assert.match(
    migrationSql,
    /UPDATE "Article"\s+SET "publishedAt" = "createdAt"\s+WHERE "published" = true AND "publishedAt" IS NULL;/,
  );
  assert.match(migrationSql, /CREATE TABLE "BlogSubmission"/);
  for (const columnPattern of [
    /"id" TEXT NOT NULL/,
    /"authorId" TEXT NOT NULL/,
    /"articleId" TEXT,/,
    /"baseVersion" INTEGER NOT NULL DEFAULT 0/,
    /"revision" INTEGER NOT NULL DEFAULT 1/,
    /"status" TEXT NOT NULL DEFAULT 'draft'/,
    /"title" TEXT NOT NULL DEFAULT ''/,
    /"summary" TEXT NOT NULL DEFAULT ''/,
    /"body" TEXT NOT NULL DEFAULT ''/,
    /"proposedSlug" TEXT NOT NULL DEFAULT ''/,
    /"projectSlug" TEXT NOT NULL DEFAULT ''/,
    /"createdAt" TIMESTAMP\(3\) NOT NULL DEFAULT CURRENT_TIMESTAMP/,
    /"updatedAt" TIMESTAMP\(3\) NOT NULL/,
    /"submittedAt" TIMESTAMP\(3\),/,
    /"reviewerId" TEXT,/,
    /"decidedAt" TIMESTAMP\(3\),/,
    /"decisionReason" TEXT,/,
  ]) {
    assert.match(migrationSql, columnPattern);
  }
  assert.match(migrationSql, /CREATE INDEX "Article_kind_published_publishedAt_id_idx" ON "Article"\("kind", "published", "publishedAt", "id"\);/);
  assert.match(migrationSql, /CREATE INDEX "BlogSubmission_authorId_updatedAt_id_idx" ON "BlogSubmission"\("authorId", "updatedAt", "id"\);/);
  assert.match(migrationSql, /CREATE INDEX "BlogSubmission_status_submittedAt_id_idx" ON "BlogSubmission"\("status", "submittedAt", "id"\);/);
  assert.match(migrationSql, /CREATE INDEX "BlogSubmission_articleId_status_idx" ON "BlogSubmission"\("articleId", "status"\);/);
  assert.match(migrationSql, /CREATE INDEX "BlogSubmission_reviewerId_idx" ON "BlogSubmission"\("reviewerId"\);/);
  assert.match(migrationSql, /FOREIGN KEY \("authorId"\) REFERENCES "User"\("id"\) ON DELETE CASCADE ON UPDATE CASCADE/);
  assert.match(migrationSql, /FOREIGN KEY \("articleId"\) REFERENCES "Article"\("id"\) ON DELETE CASCADE ON UPDATE CASCADE/);
  assert.match(migrationSql, /FOREIGN KEY \("reviewerId"\) REFERENCES "User"\("id"\) ON DELETE SET NULL ON UPDATE CASCADE/);

  assert.match(imageMigrationSql, /CREATE TABLE "BlogImage"/);
  assert.match(imageMigrationSql, /"data" BYTEA NOT NULL/);
  assert.match(imageMigrationSql, /"mimeType" TEXT NOT NULL DEFAULT 'image\/webp'/);
  assert.match(imageMigrationSql, /CONSTRAINT "BlogImage_dimensions_check" CHECK \("width" > 0 AND "height" > 0\)/);
  assert.match(imageMigrationSql, /CREATE TABLE "BlogImageReference"/);
  assert.match(imageMigrationSql, /CONSTRAINT "BlogImageReference_target_check" CHECK/);
  assert.match(imageMigrationSql, /CREATE UNIQUE INDEX "BlogImageReference_imageId_submissionId_revision_key"/);
  assert.match(imageMigrationSql, /CREATE UNIQUE INDEX "BlogImageReference_imageId_articleId_contentVersion_key"/);
  assert.match(imageMigrationSql, /FOREIGN KEY \("authorId"\) REFERENCES "User"\("id"\) ON DELETE CASCADE ON UPDATE CASCADE/);
  assert.match(imageMigrationSql, /FOREIGN KEY \("submissionId"\) REFERENCES "BlogSubmission"\("id"\) ON DELETE CASCADE ON UPDATE CASCADE/);
  assert.match(imageMigrationSql, /FOREIGN KEY \("articleId"\) REFERENCES "Article"\("id"\) ON DELETE CASCADE ON UPDATE CASCADE/);
});
