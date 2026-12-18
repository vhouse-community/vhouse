import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { startTestApp } from "./test-app";
import { Database } from "../src/database";
import { registerAccount, verificationMailbox } from "./auth-helpers";

const submitter = { email: "submitter@example.com", password: "example-passphrase", name: "معرفی‌کنندهٔ ابزار", handle: "tool-submitter" };
const voter = { email: "voter@example.com", password: "example-passphrase", name: "رأی‌دهنده", handle: "tool-voter" };
const editor = { email: "editor@example.com", password: "example-passphrase", name: "ویرایشگر ابزارها", handle: "tool-editor" };

const cursor = {
  name: "Cursor",
  tagline: "ویرایشگر کد با دستیار هوش مصنوعی",
  description: "ویرایشگر کدی که گفت‌وگو، ویرایش چندفایلی و تکمیل کد را در یک محیط کاری جمع می‌کند.",
  website: "https://cursor.example.test/",
  category: "ide",
  tags: ["multiple_models", "desktop", "multiple_models"],
  pricing: "freemium",
  catalogId: "harness/cursor",
};

const lovable = {
  name: "Lovable",
  tagline: "ساخت اپلیکیشن وب از روی توصیف متنی",
  description: "سازندهٔ اپلیکیشن وب که از توصیف شما صفحه و پایگاه داده می‌سازد.",
  website: "https://lovable.example.test",
  category: "app_builder",
  tags: ["web"],
  pricing: "freemium",
  catalogId: "",
};

const aider = {
  name: "Aider",
  tagline: "همکار کد خط فرمان که هر تغییر را در گیت ثبت می‌کند",
  description: "ابزار متن‌باز در ترمینال که فایل‌های مخزن را می‌خواند و تغییر پیشنهاد می‌دهد.",
  website: "https://aider.example.test",
  category: "cli",
  tags: ["open_source"],
  pricing: "open_source",
  catalogId: "",
};

test("tools directory moderates submissions, votes, sorting, filters, and project usage", async (t) => {
  process.env.COOKIE_SECURE = "false";
  const { app, base } = await startTestApp(t);

  function request(path: string, method = "GET", body?: object, session?: string) {
    const headers = new Headers();
    if (session) headers.set("Cookie", session);
    if (body) headers.set("Content-Type", "application/json");
    return fetch(`${base}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  }

  const mailbox = verificationMailbox(t);
  const post = (path: string, body: object) => request(path, "POST", body);
  const submitterCookie = await registerAccount(mailbox, post, submitter);
  const voterCookie = await registerAccount(mailbox, post, voter);
  const editorCookie = await registerAccount(mailbox, post, editor);

  const database = app.get(Database);
  const adminRole = await database.role.findUniqueOrThrow({ where: { key: "admin" } });
  const { id: editorId } = await database.user.findUniqueOrThrow({ where: { handle: editor.handle } });
  await database.userRole.create({ data: { userId: editorId, roleId: adminRole.id } });

  // Submission: members only, validated, and pending until an editor approves it.
  assert.equal((await request("/tools", "POST", cursor)).status, 401);
  assert.equal((await request("/tools", "POST", { ...cursor, category: "unknown" }, submitterCookie)).status, 400);
  assert.equal((await request("/tools", "POST", { ...cursor, website: "javascript:alert(1)" }, submitterCookie)).status, 400);

  const created = await request("/tools", "POST", cursor, submitterCookie);
  assert.equal(created.status, 201);
  assert.deepEqual(await created.json(), { slug: "cursor", status: "pending" });

  assert.equal((await request("/tools")).status, 200);
  assert.equal((await (await request("/tools")).json()).items.length, 0);
  assert.equal((await request("/tools/cursor")).status, 404);
  assert.equal((await request("/tools/cursor", "GET", undefined, voterCookie)).status, 404);
  const submitterView = await (await request("/tools/cursor", "GET", undefined, submitterCookie)).json();
  assert.equal(submitterView.status, "pending");
  assert.deepEqual(submitterView.tags, ["multiple_models", "desktop"]);

  // Duplicates by normalized name or website host return 409 with the existing slug.
  const sameName = await request("/tools", "POST", { ...lovable, name: "cursor", website: "https://other.example.test" }, submitterCookie);
  assert.equal(sameName.status, 409);
  assert.equal((await sameName.json()).slug, "cursor");
  const sameHost = await request("/tools", "POST", {
    ...aider, name: "Cursor Pro", website: "https://www.cursor.example.test/download",
  }, submitterCookie);
  assert.equal(sameHost.status, 409);
  assert.equal((await sameHost.json()).slug, "cursor");

  // Review queue: editors approve, other members cannot.
  const queue = await (await request("/admin/tools", "GET", undefined, editorCookie)).json();
  assert.equal(queue.meta.total, 1);
  const [pendingCursor] = queue.data;
  assert.equal(pendingCursor.slug, "cursor");
  assert.equal(pendingCursor.submitter.handle, submitter.handle);
  assert.equal((await request("/admin/tools", "GET", undefined, voterCookie)).status, 403);
  assert.equal((await request(`/admin/tools/${pendingCursor.id}`, "PATCH", { status: "approved" }, voterCookie)).status, 403);
  assert.equal((await request(`/admin/tools/${pendingCursor.id}`, "PATCH", { status: "approved" }, submitterCookie)).status, 403);

  const approve = (id: string, status: string) => request(`/admin/tools/${id}`, "PATCH", { status }, editorCookie);
  assert.equal((await approve("missing", "approved")).status, 404);
  const approved = await approve(pendingCursor.id, "approved");
  assert.equal(approved.status, 200);
  assert.equal((await approved.json()).status, "approved");

  const listed = await (await request("/tools")).json();
  assert.deepEqual(listed.items.map((item: { slug: string }) => item.slug), ["cursor"]);
  assert.equal((await (await request("/tools/cursor")).json()).status, "approved");

  // Two more approved tools, with explicit creation dates so the sort order is deterministic.
  assert.equal((await request("/tools", "POST", lovable, submitterCookie)).status, 201);
  assert.equal((await request("/tools", "POST", aider, submitterCookie)).status, 201);
  const pending = await (await request("/admin/tools?limit=50", "GET", undefined, editorCookie)).json();
  const idBySlug = new Map<string, string>(pending.data.map((item: { slug: string; id: string }) => [item.slug, item.id]));
  assert.equal((await approve(idBySlug.get("lovable")!, "approved")).status, 200);
  assert.equal((await approve(idBySlug.get("aider")!, "approved")).status, 200);
  await database.tool.update({ where: { slug: "cursor" }, data: { createdAt: new Date("2026-01-01T00:00:00Z") } });
  await database.tool.update({ where: { slug: "lovable" }, data: { createdAt: new Date("2026-01-02T00:00:00Z") } });
  await database.tool.update({ where: { slug: "aider" }, data: { createdAt: new Date("2026-01-03T00:00:00Z") } });

  // Votes are unique per member and idempotent; guests cannot vote.
  const vote = (slug: string, voted: boolean, session: string) => request(`/tools/${slug}/vote`, "PUT", { voted }, session);
  assert.equal((await request("/tools/cursor/vote", "PUT", { voted: true })).status, 401);
  for (const result of await Promise.all([vote("cursor", true, voterCookie), vote("cursor", true, voterCookie)])) {
    assert.equal(result.status, 200);
    assert.deepEqual(await result.json(), { voted: true, votes: 1 });
  }
  assert.deepEqual(await (await vote("cursor", true, submitterCookie)).json(), { voted: true, votes: 2 });
  assert.deepEqual(await (await vote("cursor", false, voterCookie)).json(), { voted: false, votes: 1 });
  assert.deepEqual(await (await vote("aider", true, voterCookie)).json(), { voted: true, votes: 1 });
  assert.deepEqual(await (await vote("aider", true, submitterCookie)).json(), { voted: true, votes: 2 });
  assert.equal((await (await request("/tools/cursor", "GET", undefined, submitterCookie)).json()).voted, true);
  assert.equal((await (await request("/tools/cursor", "GET", undefined, voterCookie)).json()).voted, false);

  const slugs = async (query: string) =>
    (await (await request(`/tools${query}`)).json()).items.map((item: { slug: string }) => item.slug);
  assert.deepEqual(await slugs("?sort=top"), ["aider", "cursor", "lovable"]);
  assert.deepEqual(await slugs(""), ["aider", "cursor", "lovable"]);
  assert.deepEqual(await slugs("?sort=new"), ["aider", "lovable", "cursor"]);

  // Projects whose aiStack includes a catalog id count toward usedBy.
  await database.project.create({
    data: {
      slug: "cursor-notes",
      name: "یادداشت‌های ساخت",
      tagline: "پروژه‌ای با Cursor ساخته شده",
      description: "پروژهٔ آزمایشی برای شمارش استفاده از ابزار در فهرست.",
      category: "dev",
      stage: "building",
      website: "",
      tags: [],
      art: "workspace",
      makerId: (await database.user.findUniqueOrThrow({ where: { handle: submitter.handle } })).id,
      aiStack: [{ id: "harness/cursor", name: "Cursor", kind: "harness" }],
    },
  });
  const cursorDetail = await (await request("/tools/cursor")).json();
  assert.equal(cursorDetail.usedBy, 1);
  assert.deepEqual(cursorDetail.projects, [{ slug: "cursor-notes", name: "یادداشت‌های ساخت", tagline: "پروژه‌ای با Cursor ساخته شده" }]);
  assert.equal((await (await request("/tools/aider")).json()).usedBy, 0);
  assert.deepEqual(await slugs("?sort=used"), ["cursor", "aider", "lovable"]);

  // Search, category, and tag filters.
  assert.deepEqual(await slugs("?q=aider"), ["aider"]);
  assert.deepEqual(await slugs("?category=cli"), ["aider"]);
  assert.deepEqual(await slugs("?tag=open_source"), ["aider"]);
  assert.deepEqual(await slugs("?tag=web"), ["lovable"]);
  assert.equal((await request("/tools?tag=unknown")).status, 400);
  assert.equal((await request("/tools?sort=bogus")).status, 400);

  // Rejected tools leave the public directory; submitters and editors can still open them.
  const rejected = await approve(idBySlug.get("lovable")!, "rejected");
  assert.equal(rejected.status, 200);
  assert.deepEqual(await slugs(""), ["aider", "cursor"]);
  assert.equal((await request("/tools/lovable")).status, 404);
  assert.equal((await request("/tools/lovable", "GET", undefined, voterCookie)).status, 404);
  assert.equal((await (await request("/tools/lovable", "GET", undefined, submitterCookie)).json()).status, "rejected");
  assert.equal((await (await request("/tools/lovable", "GET", undefined, editorCookie)).json()).status, "rejected");
  assert.equal((await vote("lovable", true, voterCookie)).status, 404);

  // Shared code hosts compare by repository, so two GitHub projects are not duplicates.
  const repoTool = { ...aider, tagline: "ابزار نمونه روی یک مخزن گیت‌هاب" };
  assert.equal((await request("/tools", "POST", { ...repoTool, name: "Repo Tool One", website: "https://github.com/acme/one" }, submitterCookie)).status, 201);
  assert.equal((await request("/tools", "POST", { ...repoTool, name: "Repo Tool Two", website: "https://github.com/acme/two" }, submitterCookie)).status, 201);
  const sameRepo = await request("/tools", "POST", { ...repoTool, name: "Repo Tool Three", website: "https://github.com/Acme/One/releases" }, submitterCookie);
  assert.equal(sameRepo.status, 409);
  assert.equal((await sameRepo.json()).slug, "repo-tool-one");

  // Deleting a voter removes their votes and updates cached counts.
  const { id: voterId } = await database.user.findUniqueOrThrow({ where: { handle: voter.handle } });
  assert.equal((await request(`/admin/users/${voterId}`, "DELETE", undefined, editorCookie)).status, 200);
  assert.equal((await (await request("/tools/aider")).json()).votes, 1);
  assert.equal((await (await request("/tools/cursor")).json()).votes, 1);
});
