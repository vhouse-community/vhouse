import { fork } from "node:child_process";
import { once } from "node:events";
import { resolve } from "node:path";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { connect } from "./mcp";

test.use({ hasTouch: true });

const image = {
  name: "screen.png", mimeType: "image/png",
  buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWNoUHAAAAIEAOHwwlK7AAAAAElFTkSuQmCC", "base64"),
};

async function login(request: APIRequestContext, email: string) {
  await expect(await request.post("/api/auth/login", {
    data: { email, password: "VHouse-demo-2026" },
  })).toBeOK();
}

async function write(page: Page, title: string) {
  await page.goto("/en/dashboard/blogs/new");
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByLabel("Summary", { exact: true }).fill("From a private draft to a public article");
  await page.locator(".ProseMirror").click();
  await page.getByLabel("Import Markdown file").setInputFiles({
    name: "post.md", mimeType: "text/markdown",
    buffer: Buffer.from("## گزارش\n\nvhouse برای برنامه‌نویسان فارسی‌زبان مفید است، نسخهٔ ۲.۰!\n\nAn English paragraph with فارسی.\n\n![Screen](./screen.png)"),
  });
  await page.getByLabel("Choose local image copies").setInputFiles(image);
  await expect(page.getByText("Markdown imported.")).toBeVisible();
  const editor = page.locator(".ProseMirror");
  await editor.locator("p").filter({ hasText: "An English paragraph" }).click({ position: { x: 10, y: 10 } });
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.insertText("Implementation notes");
  await expect(editor.locator("p").nth(2)).toHaveText("Implementation notes");
  await page.keyboard.press("Alt+ArrowUp");
  await expect(editor.locator("p").nth(1)).toHaveText("Implementation notes");
  await page.getByRole("button", { name: "Move block up" }).tap();
  await expect(editor.locator("p").first()).toHaveText("Implementation notes");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page).toHaveURL(/\/blogs\/[^/]+\/edit$/);
  await page.reload();
  await expect(editor.locator("p").first()).toHaveText("Implementation notes");
  await expect(editor).toContainText("برنامه‌نویسان");
  return page.url().split("/").at(-2)!;
}

test("member draft → panel feedback → MCP approval → published revision", async ({ page, browser, request, baseURL, browserName }) => {
  const title = "Review journey " + browserName;
  const panel = await browser.newPage({ baseURL });
  const reader = await browser.newPage({ baseURL });
  await login(page.request, "review-writer@example.test");
  await login(panel.request, "maker@vhouse.local");
  await login(request, "review-reader@example.test");

  const id = await write(page, title);
  const path = "/api/me/blogs/" + id;
  const draft = await (await page.request.get(path)).json();
  const imageURL = draft.body.match(/\/api\/blog-images\/[\w-]+/)[0];
  expect((await request.get(path)).status()).toBe(404);
  expect((await reader.request.get(path)).status()).toBe(401);
  expect((await panel.request.get(imageURL)).status()).toBe(404);
  await page.getByRole("button", { name: "Submit for review" }).click();
  await expect(page.getByText("Pending review")).toBeVisible();
  expect((await request.get(imageURL)).status()).toBe(404);
  await panel.goto("http://127.0.0.1:4500/articles");
  await panel.getByRole("tab", { name: /صف بررسی بلاگ‌ها/ }).click();
  await panel.getByRole("row").filter({ hasText: title }).getByRole("button", { name: /بررسی و پیش‌نمایش/ }).click();
  const dialog = panel.getByRole("dialog");
  const preview = dialog.getByRole("img", { name: "Screen" });
  await expect(preview).toHaveAttribute("src", imageURL);
  await preview.scrollIntoViewIfNeeded();
  await expect(preview).toHaveJSProperty("naturalWidth", 1);
  const reason = "Private note for " + browserName;
  await dialog.locator("#blog-reject-reason").fill(reason);
  await dialog.getByRole("button", { name: /رد ارسال/ }).click();
  await expect(dialog).toBeHidden();
  expect(JSON.stringify(await (await reader.request.get("/api/hub/articles")).json())).not.toContain(title);
  await page.reload();
  await expect(page.getByText(reason)).toBeVisible();
  expect((await request.get(path)).status()).toBe(404);
  expect((await request.get("/api/admin/blog-submissions/" + id)).status()).toBe(403);
  await page.getByRole("button", { name: "Start a revision" }).click();
  const revisionEditor = page.locator(".ProseMirror");
  await expect(revisionEditor.locator("img")).toHaveAttribute("src", imageURL);
  // Place the caret in text; clicking the editor center can select its image.
  await revisionEditor.locator("p").first().click();
  await page.keyboard.press("Home");
  await page.keyboard.insertText("Revised ");
  await expect(revisionEditor.locator("img")).toHaveAttribute("src", imageURL);
  await page.getByRole("button", { name: "Submit for review" }).click();
  await expect(page.getByText("Pending review")).toBeVisible();
  const revisedId = page.url().split("/").at(-2)!;
  expect(revisedId).not.toBe(id);
  const mcp = await connect(panel.request, baseURL!, true);
  try {
    const review = await mcp.result("admin_get_blog_submission", { id: revisedId });
    expect(review.body).toContain("Revised");
    expect(review.body).toContain(imageURL);
    const inspected = await mcp.call("admin_get_blog_submission", {
      id: revisedId, revision: review.revision, imageId: imageURL.split("/").at(-1),
    });
    const bytes = await (await panel.request.get(imageURL)).body();
    expect(inspected.content).toEqual([{ type: "image", mimeType: "image/webp", data: bytes.toString("base64") }]);
    const approve = { id: revisedId, revision: review.revision, decision: "approve" };
    const decision = await mcp.result("admin_review_blog_submission", approve);
    expect(await mcp.result("admin_review_blog_submission", approve)).toEqual(decision);

    const slug = title.toLowerCase().replaceAll(" ", "-");
    const listing = await (await reader.request.get("/api/hub/articles?kind=blog")).json();
    expect(listing.filter((post: { title: string }) => post.title === title)).toHaveLength(1);
    expect(JSON.stringify(listing)).not.toContain(reason);
    const live = async () => (await reader.request.get("/api/hub/articles/" + slug)).json();
    const published = await live();
    expect(published).toMatchObject({ id: decision.articleId, body: review.body, author: { handle: "review-writer" } });
    expect(JSON.stringify(published)).not.toContain(reason);
    expect(await (await reader.request.get(imageURL)).body()).toEqual(bytes);
    await reader.goto("/en/blog/" + slug);
    await expect(reader.locator("article p").filter({ hasText: "برنامه‌نویسان" })).toHaveAttribute("dir", "rtl");
    await expect(reader.locator("article p").filter({ hasText: "An English paragraph" })).toHaveAttribute("dir", "ltr");

    const created = await page.request.post("/api/me/blogs", { data: { articleId: published.id } });
    await expect(created).toBeOK();
    const edit = await created.json();
    await page.goto("/en/dashboard/blogs/" + edit.id + "/edit");
    await page.getByText("Image details", { exact: true }).click();
    await page.getByLabel("Replace image").setInputFiles({
      ...image, buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAD0lEQVQImWNgaGAAIQgFAA4OAgHj5clFAAAAAElFTkSuQmCC", "base64"),
    });
    await expect(page.locator(".ProseMirror img").first()).not.toHaveAttribute("src", imageURL);
    await page.getByRole("button", { name: "Submit for review" }).click();
    const withdraw = page.getByRole("button", { name: "Withdraw for editing" });
    await expect(withdraw).toBeVisible();
    const proposed = await mcp.result("admin_get_blog_submission", { id: edit.id });
    const replacement = proposed.body.match(/\/api\/blog-images\/[\w-]+/)[0];
    expect(replacement).not.toBe(imageURL);
    expect((await reader.request.get(replacement)).status()).toBe(404);
    expect((await live()).body).toBe(published.body);
    await withdraw.click();
    await page.getByRole("button", { name: "Submit for review" }).click();
    await expect(withdraw).toBeVisible();
    const stale = { id: edit.id, revision: proposed.revision, decision: "approve" };
    expect((await mcp.result("admin_review_blog_submission", stale, true)).statusCode).toBe(409);
    expect((await live()).body).toBe(published.body);
    const fresh = await mcp.result("admin_get_blog_submission", { id: edit.id });
    await mcp.result("admin_review_blog_submission", { ...stale, revision: fresh.revision });
    expect(await live()).toMatchObject({ id: published.id, slug, body: fresh.body, author: published.author });
    expect((await reader.request.get(imageURL)).status()).toBe(404);
    const visible = await reader.request.get(replacement);
    await expect(visible).toBeOK();
    expect(await visible.body()).not.toEqual(bytes);
  } finally {
    await mcp.close();
  }
  await panel.close();
  await reader.close();
});

test("a connected MCP client loses review access and create alone cannot publish", async ({ page, request, baseURL, browserName }) => {
  const admin = page.request;
  await login(admin, "maker@vhouse.local");
  await login(request, "review-reader@example.test");
  const role = "create_only_" + browserName;
  await expect(await admin.post("/api/admin/rbac/roles", { data: {
    key: role, name: "Create only", permissions: ["admin.access", "mcp.admin", "articles.create"],
  } })).toBeOK();
  const assign = async (roleKeys: string[]) => {
    await expect(await admin.put("/api/admin/users/review-reader/roles", { data: { roleKeys } })).toBeOK();
  };
  await assign(["admin"]);
  const mcp = await connect(request, baseURL!, true);
  try {
    const post = { title: "Admin post", summary: "An admin publication", kind: "blog", published: true,
      body: "Published once", slug: "owned-" + browserName };
    const published = await mcp.result("admin_save_article", post);
    expect(published.author.handle).toBe("review-reader");
    await mcp.result("admin_list_blog_submissions", {});
    await assign([role]);
    await expect(mcp.call("admin_list_blog_submissions", {})).rejects.toThrow(/not found/i);
    for (const slug of ["forbidden-" + browserName, "vhouse-launch-notes"]) {
      expect((await mcp.result("admin_save_article", { ...post, slug }, true)).statusCode).toBe(403);
    }
    expect((await request.get("/api/hub/articles/forbidden-" + browserName)).status()).toBe(404);
  } finally {
    await assign([]);
    await mcp.close();
  }
});

test("pausing submissions preserves live reads, review and community posting", async ({ page, request, browserName }) => {
  const admin = page.request;
  await login(admin, "maker@vhouse.local");
  await login(request, "review-writer@example.test");
  const content = { title: "Community test", body: "A maker shares an update." };
  const unsafe = await request.post("/api/me/blogs", { data: { body: "<script>privateMarker</script>" } });
  expect(unsafe.status()).toBe(400);
  expect(await unsafe.text()).not.toContain("privateMarker");
  const draft = await request.post("/api/me/blogs", { data: { ...content, summary: "A private draft" } });
  await expect(draft).toBeOK();
  const { id, revision } = await draft.json();
  await expect(await request.post("/api/me/blogs/" + id + "/submit", { data: { revision } })).toBeOK();

  const server = fork(resolve("tests/review/paused.ts"), {
    cwd: resolve(process.env.VHOUSE_REVIEW_API_DIR || "apps/api"),
    execArgv: ["--import", "tsx"],
    env: { ...process.env, NODE_ENV: "test", BLOG_SUBMISSIONS_ENABLED: "false",
      DATABASE_URL: process.env.VHOUSE_REVIEW_POSTGRES || process.env.VHOUSE_TEST_DATABASE },
  });
  try {
    const [origin] = await once(server, "message", { signal: AbortSignal.timeout(20_000) });
    await expect(await request.get(origin + "/hub/articles/vhouse-launch-notes")).toBeOK();
    const review = origin + "/admin/blog-submissions/" + id;
    await expect(await admin.get(review)).toBeOK();
    await expect(await admin.post(review + "/review", {
      data: { revision, decision: "reject", reason: "Please add an example." },
    })).toBeOK();
    const another = await request.post(origin + "/me/blogs", { data: { rejectedSubmissionId: id } });
    const copy = await another.json();
    expect((await request.post(origin + "/me/blogs/" + copy.id + "/submit", {
      data: { revision: copy.revision },
    })).status()).toBe(503);
  } finally {
    server.kill();
  }

  const post = await request.post("/api/posts", { data: { ...content, kind: "discussion" } });
  await expect(post).toBeOK();
  await expect(await admin.post("/api/hub/posts/" + (await post.json()).id + "/thread", {
    data: { body: "Thanks for sharing!" },
  })).toBeOK();
  const slug = "peer-" + browserName;
  await expect(await request.post("/api/hub/groups", {
    data: { slug, name: "Peer group", description: "A group for makers.", kind: "topic" },
  })).toBeOK();
  await expect(await request.post("/api/hub/groups/" + slug + "/posts", { data: content })).toBeOK();
  const update = { ...content, kind: "update", projectSlug: "hamnevesht" };
  expect((await request.post("/api/posts", { data: update })).status()).toBe(403);
  await expect(await admin.post("/api/posts", { data: update })).toBeOK();
});
