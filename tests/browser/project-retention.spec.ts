import { expect, test } from "@playwright/test";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { shiftDay, tehranWeekStart } from "../../apps/api/src/time";
import { register } from "./mailbox";

test("followed project updates survive a new session and appear in an opted-in Tehran recap", async ({ page, browser, baseURL }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 390, height: 844 });
  const slug = "daftar";
  const updateTitle = "Daftar reached a publishing milestone";
  const unrelated = "An unrelated Hamnevesht update";
  const account = {
    name: "Watchlist Tester", handle: "watchlist-tester",
    email: "watchlist-tester@example.test", password: "Watchlist-test-2026",
  };
  const maker = await browser.newContext({ baseURL });
  const otherDevice = await browser.newContext({ baseURL, viewport: { width: 320, height: 800 } });
  let testRequestId: string | undefined;
  try {
    expect((await maker.request.post("/api/auth/login", {
      data: { email: "maker@vhouse.local", password: "VHouse-demo-2026" },
    })).ok()).toBe(true);
    const publish = await maker.request.post("/api/posts", {
      data: { projectSlug: slug, kind: "update", title: updateTitle, body: "A new editor shipped for beta readers." },
    });
    expect(publish.status()).toBe(201);
    const { id } = await publish.json();
    const another = await maker.request.post("/api/posts", {
      data: { projectSlug: "hamnevesht", kind: "update", title: unrelated, body: "This update is for another project." },
    });
    expect(another.status()).toBe(201);
    const hidden = await maker.request.post("/api/posts", {
      data: { projectSlug: slug, kind: "update", title: "Hidden watchlist update", body: "A moderated update." },
    });
    expect(hidden.status()).toBe(201);

    const close = tehranWeekStart();
    const start = shiftDay(close, -7);
    const friday = shiftDay(close, -1);
    const db = new DatabaseSync(fileURLToPath(process.env.VHOUSE_TEST_DATABASE!));
    try {
      // Friday night in Tehran is still inside the closed week.
      db.prepare('UPDATE "Post" SET "createdAt"=? WHERE id=?').run(Date.parse(`${friday}T23:59:59+03:30`), id);
      db.prepare('UPDATE "Post" SET "createdAt"=?, hidden=1 WHERE id=?').run(Date.parse(`${start}T01:00:00+03:30`), (await hidden.json()).id);
      const projectId = db.prepare('SELECT id FROM "Project" WHERE slug=?').get(slug)!.id!;
      db.prepare('UPDATE "Project" SET "createdAt"=? WHERE id=?').run(Date.parse(`${start}T01:00:00+03:30`), projectId);
      db.prepare('DELETE FROM "Event" WHERE "projectId"=? AND day>=? AND day<=?').run(projectId, start, close);
      const addEvent = db.prepare('INSERT INTO "Event" ("projectId", kind, day, "viewerHash") VALUES (?, ?, ?, ?)');
      addEvent.run(projectId, "view", start, "watchlist-start");
      addEvent.run(projectId, "view", friday, "watchlist-friday");
      addEvent.run(projectId, "click", friday, "watchlist-friday");
      addEvent.run(projectId, "view", close, "watchlist-next-week");
    } finally { db.close(); }
    const recap = await (await maker.request.get("/api/dashboard/weekly-recap")).json();
    expect(recap).toMatchObject({ startDay: start, lastDay: friday, includeWatched: false });
    expect(recap.projects).toEqual(expect.arrayContaining([expect.objectContaining({
      slug, views: 2, clicks: 1, coverage: "partial",
    })]));

    await page.goto(`/en/projects/${slug}`, { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("link", { name: "Follow project", exact: true })).toHaveAttribute("href", /\/login\?next=/);
    expect((await page.request.put(`/api/projects/${slug}/watch`, { data: { active: true } })).status()).toBe(401);
    await register(page.request, account);
    const testRequest = await maker.request.post("/api/posts/test-requests", { data: {
      projectSlug: slug, title: "Test the first note", body: "Try saving a note and tell us what happened.",
      audience: "New users", demoUrl: "https://example.com/", minutes: 5, target: 3,
    } });
    expect(testRequest.status()).toBe(201);
    const testPost = await testRequest.json();
    testRequestId = testPost.id;
    const result = await page.request.post(`/api/posts/${testPost.id}/test-results`, { data: { body: "Saving the note worked." } });
    expect(result.status()).toBe(201);
    const { id: replyId } = await result.json();
    const feedbackDb = new DatabaseSync(fileURLToPath(process.env.VHOUSE_TEST_DATABASE!));
    try {
      feedbackDb.prepare('UPDATE "Reply" SET "createdAt"=? WHERE id=?').run(Date.parse(`${friday}T12:00:00+03:30`), replyId);
    } finally { feedbackDb.close(); }
    const recapProject = async () => (await (await maker.request.get("/api/dashboard/weekly-recap")).json())
      .projects.find((project: { slug: string }) => project.slug === slug);
    expect(await recapProject()).toMatchObject({ pending: 1, helpful: 0 });
    expect((await maker.request.patch(`/api/posts/${testPost.id}/test-results/${replyId}`, {
      data: { reviewed: true, helpful: true },
    })).ok()).toBe(true);
    expect(await recapProject()).toMatchObject({ pending: 0, helpful: 1 });

    await page.reload({ waitUntil: "domcontentloaded" });
    const follow = page.getByRole("button", { name: "Follow project", exact: true });
    await follow.click();
    await expect(follow).toHaveAttribute("aria-pressed", "true");
    const repeated = await Promise.all([true, true].map(active => page.request.put(`/api/projects/${slug}/watch`, { data: { active } })));
    expect(repeated.every(response => response.ok())).toBe(true);

    expect((await otherDevice.request.post("/api/auth/login", {
      data: { email: account.email, password: account.password },
    })).ok()).toBe(true);
    const member = await otherDevice.newPage();
    await member.goto("/en/following#project-watchlist", { waitUntil: "domcontentloaded" });
    const watchlist = member.getByRole("region", { name: "Project watchlist" });
    await expect(watchlist.getByRole("link", { name: "دفتر", exact: true })).toBeVisible();
    await expect(member.getByRole("link", { name: updateTitle, exact: true })).toBeVisible();
    await expect(member.getByRole("link", { name: unrelated, exact: true })).toHaveCount(0);
    await expect(member.getByText("Hidden watchlist update")).toHaveCount(0);
    expect(await member.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    const preference = watchlist.getByRole("checkbox");
    await expect(preference).not.toBeChecked();
    await preference.check();
    await expect(preference).toBeChecked();
    await expect(preference).toBeEnabled();
    await watchlist.getByRole("link", { name: "View weekly recap" }).click();
    const panel = member.getByRole("region", { name: "Weekly recap" });
    await expect(panel.getByRole("link", { name: updateTitle })).toBeVisible();
    await expect(panel.getByText("Hidden watchlist update")).toHaveCount(0);
    await expect(panel.getByText("Last completed week in Tehran")).toBeVisible();

    await member.goto("/en/following", { waitUntil: "domcontentloaded" });
    await watchlist.getByRole("button", { name: "Unfollow دفتر" }).click();
    await expect(watchlist.getByText("Follow a project to see its build updates here.")).toBeVisible();
    await expect(member.getByRole("link", { name: updateTitle, exact: true })).toHaveCount(0);
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(follow).toHaveAttribute("aria-pressed", "false");
    expect((await page.request.put(`/api/projects/${slug}/watch`, { data: { active: false } })).ok()).toBe(true);
  } finally {
    if (testRequestId) await maker.request.patch(`/api/posts/${testRequestId}/test-request`, { data: { closed: true } }).catch(() => {});
    await otherDevice.close();
    await maker.close();
  }
});
