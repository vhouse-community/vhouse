import "reflect-metadata";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createApp } from "../src/app";
import { Database } from "../src/database";
import { shiftDay, tehranDay, tehranWeekStart } from "../src/time";

const owner = {
  email: "owner@example.com",
  password: "example-passphrase",
  name: "سازنده اول",
  handle: "owner",
};

const project = {
  name: "Example Project",
  tagline: "به تیم سازنده کمک می‌کند.",
  description: "این پروژه برای تست رابط برنامه‌نویسی ساخته شده است.",
  category: "dev",
  stage: "open-source",
  website: "https://example.com",
  tags: ["TypeScript"],
};

function cookie(response: Response) {
  const header = response.headers.get("set-cookie");
  assert.ok(header);
  assert.match(header, /HttpOnly/i);
  assert.match(header, /SameSite=Lax/i);
  return header.split(";")[0];
}

test("Tehran launch weeks begin on Saturday at local midnight", () => {
  assert.equal(tehranDay(new Date("2026-11-27T20:29:59Z")), "2026-11-27");
  assert.equal(tehranWeekStart(new Date("2026-11-27T20:29:59Z")), "2026-11-21");
  assert.equal(tehranWeekStart(new Date("2026-11-27T20:30:00Z")), "2026-11-28");
});

test("ShipIR API stores accounts, projects, votes, posts and browser-day totals", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "shipir-api-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  process.env.DATABASE_URL = `file:${join(directory, "test.db")}`;
  process.env.APP_ORIGIN = "http://localhost:3000";
  process.env.COOKIE_SECURE = "false";
  execFileSync(process.platform === "win32" ? "prisma.cmd" : "prisma", ["db", "push"], {
    stdio: "pipe",
  });

  const app = await createApp(false);
  t.after(() => app.close());
  await app.listen(0, "127.0.0.1");
  const base = await app.getUrl();

  function request(path: string, method = "GET", body?: object, session?: string, origin?: string) {
    const headers = new Headers();
    if (session) headers.set("Cookie", session);
    if (origin) headers.set("Origin", origin);
    if (body) headers.set("Content-Type", "application/json");
    return fetch(`${base}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  }

  const guest = await request("/auth/me");
  assert.equal(guest.status, 200);
  assert.equal(guest.headers.get("cache-control"), "no-store");
  assert.equal(await guest.json(), null);
  assert.equal((await request("/projects", "POST", project)).status, 401);
  assert.equal((await request("/dashboard")).status, 401);

  const rejectedOrigin = await request("/auth/register", "POST", owner, undefined, "https://other.example");
  assert.equal(rejectedOrigin.status, 403);

  const registered = await request("/auth/register", "POST", owner, undefined, "http://localhost:3000");
  assert.equal(registered.status, 201);
  const ownerCookie = cookie(registered);
  assert.deepEqual(await registered.json(), { bio: "", handle: owner.handle, name: owner.name });
  assert.equal((await request("/auth/register", "POST", owner)).status, 409);
  assert.equal((await request("/auth/login", "POST", { ...owner, password: "wrong-passphrase" })).status, 401);

  const invalid = await request("/projects", "POST", { ...project, website: "javascript:alert(1)" }, ownerCookie);
  assert.equal(invalid.status, 400);
  const badImage = Buffer.from("<svg/>").toString("base64");
  assert.equal((await request("/projects", "POST", { ...project, images: [{ data: badImage }] }, ownerCookie)).status, 400);
  const repositoryUrl = "https://github.com/example/shipir-test";
  assert.equal((await request("/projects", "POST", { ...project, repositoryUrl: "https://github.com.evil.test/example/shipir" }, ownerCookie)).status, 400);
  const published = await request("/projects", "POST", { ...project, repositoryUrl }, ownerCookie);
  assert.equal(published.status, 201);
  const saved = await published.json();
  assert.equal(saved.stage, "open-source");
  assert.equal(saved.githubUrl, repositoryUrl);
  assert.deepEqual(saved.tags, project.tags);
  const path = `/projects/${saved.slug}`;

  const edited = await request(path, "PATCH", { ...project, stage: "beta" }, ownerCookie);
  assert.equal(edited.status, 200);
  const updatedProject = await edited.json();
  assert.equal(updatedProject.stage, "beta");
  assert.equal(updatedProject.githubUrl, repositoryUrl);

  const other = await request("/auth/register", "POST", {
    ...owner, email: "other@example.com", name: "سازنده دوم", handle: "other",
  });
  assert.equal(other.status, 201);
  const otherCookie = cookie(other);
  assert.equal((await request(path, "PATCH", project, otherCookie)).status, 403);

  const vote = () => request(`${path}/vote`, "POST", { voted: true }, otherCookie);
  const concurrent = await Promise.all([vote(), vote()]);
  for (const response of concurrent) {
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { voted: true, votes: 1 });
  }
  const unvoted = await request(`${path}/vote`, "POST", { voted: false }, otherCookie);
  assert.deepEqual(await unvoted.json(), { voted: false, votes: 0 });

  const viewed = await request(`${path}/event`, "POST", { kind: "view" });
  assert.equal(viewed.status, 204);
  const visitor = cookie(viewed);
  assert.equal((await request(`${path}/event`, "POST", { kind: "view" }, visitor)).status, 204);
  assert.equal((await request(`${path}/event`, "POST", { kind: "click" }, visitor)).status, 204);
  const dashboard = await request("/dashboard", "GET", undefined, ownerCookie);
  const [metrics] = await dashboard.json();
  assert.equal(metrics.views, 1);
  assert.equal(metrics.clicks, 1);
  assert.equal(metrics.series.length, 30);
  const today = metrics.series.at(-1).day;
  assert.deepEqual(metrics.series, Array.from({ length: 30 }, (_, index) => ({
    day: shiftDay(today, index - 29), views: index === 29 ? 1 : 0, clicks: index === 29 ? 1 : 0,
  })));
  const otherDashboard = await request("/dashboard", "GET", undefined, otherCookie);
  assert.deepEqual(await otherDashboard.json(), []);

  const database = app.get(Database);
  const { id: projectId } = await database.project.findUniqueOrThrow({ where: { slug: saved.slug } });
  await database.event.createMany({
    data: [-30, -29, -7, -6, 1].map((offset) => ({
      projectId, day: shiftDay(today, offset), kind: "view", viewerHash: "window-test",
    })),
  });
  const [dated] = await (await request("/dashboard", "GET", undefined, ownerCookie)).json();
  assert.equal(dated.views, 4);
  assert.equal(dated.clicks, 1);
  assert.deepEqual(dated.series.filter((day: { views: number }) => day.views > 0).map((day: { day: string }) => day.day),
    [-29, -7, -6, 0].map((offset) => shiftDay(today, offset)));

  const update = {
    kind: "update", title: "نسخه تازه آماده شد", body: "توضیح کوتاهی برای نسخه تازه.",
    projectSlug: saved.slug,
  };
  assert.equal((await request("/posts", "POST", update, otherCookie)).status, 403);
  assert.equal((await request("/posts", "POST", update, ownerCookie)).status, 201);
  const updates = await request(`/posts?kind=update&projectSlug=${saved.slug}`);
  const [item] = await updates.json();
  const thread = await request(`/posts/${item.id}`);
  assert.equal(thread.status, 200);
  assert.deepEqual(await thread.json(), item);
  assert.equal((await request("/posts/missing")).status, 404);
  const helpTopic = await request("/posts", "POST", {
    kind: "discussion", topic: "help", title: "Need mobile testers",
    body: "I'd like feedback from people who use the app on phones.", projectSlug: saved.slug,
  }, ownerCookie);
  assert.equal(helpTopic.status, 201);
  const helpPost = await helpTopic.json();
  assert.equal(helpPost.topic, "help");
  assert.equal(helpPost.project.slug, saved.slug);
  for (const kind of ["discussion", "help"]) {
    const matchingPosts = await (await request(`/posts?kind=${kind}`)).json();
    assert.ok(matchingPosts.some((post: { id: string }) => post.id === helpPost.id));
  }
  assert.equal(item.projectSlug, saved.slug);
  assert.equal(item.project.githubUrl, repositoryUrl);
  assert.equal(item.project.openSource, false);
  assert.equal(item.maker.handle, owner.handle);
  const repliesPath = `/posts/${item.id}/replies`;
  assert.equal((await request(repliesPath, "POST", { body: "پاسخ کوتاه" })).status, 401);
  assert.equal((await request(repliesPath, "POST", { body: " " }, otherCookie)).status, 400);
  assert.equal((await request("/posts/missing/replies")).status, 404);
  for (let index = 0; index < 31; index++) {
    const reply = await request(repliesPath, "POST", { body: `پاسخ شماره ${index}` }, otherCookie);
    assert.equal(reply.status, 201);
    assert.equal((await reply.json()).maker.handle, "other");
  }
  const newest = await (await request(repliesPath)).json();
  assert.equal(newest.items.length, 30);
  assert.equal(newest.nextCursor, newest.items[0].id);
  const oldest = await (await request(`${repliesPath}?before=${newest.nextCursor}`)).json();
  assert.equal(oldest.items.length, 1);
  assert.equal(oldest.nextCursor, null);
  assert.equal(new Set([...newest.items, ...oldest.items].map((reply) => reply.id)).size, 31);
  assert.equal((await (await request(`/posts?kind=update&projectSlug=${saved.slug}`)).json())[0].replyCount, 31);
  const maker = await request(`/makers/${owner.handle}`);
  const profile = await maker.json();
  assert.equal(profile.projects[0].slug, saved.slug);
  assert.equal(profile.posts.find((post: { id: string }) => post.id === item.id)?.projectSlug, saved.slug);
  assert.ok(profile.posts.every((post: { maker: { handle: string } }) => post.maker.handle === owner.handle));
  assert.equal(Object.hasOwn(profile, "email"), false);

  assert.equal((await request("/auth/logout", "POST", undefined, ownerCookie)).status, 204);
  assert.equal(await (await request("/auth/me", "GET", undefined, ownerCookie)).json(), null);
  const login = await request("/auth/login", "POST", { email: owner.email, password: owner.password });
  assert.equal(login.status, 200);
  assert.notEqual(cookie(login), ownerCookie);

  const badLogin = { email: owner.email, password: "invalid-password" };
  let limited: Response | undefined;
  for (let attempt = 0; attempt < 13; attempt++) {
    const response = await request("/auth/login", "POST", badLogin);
    if (response.status === 429) {
      limited = response;
      break;
    }
    assert.equal(response.status, 401);
  }
  assert.ok(limited);
  assert.ok(Number(limited.headers.get("retry-after")) > 0);
  assert.equal((await request("/health")).status, 200);
});
