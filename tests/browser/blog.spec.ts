import { expect, test, type APIRequestContext } from "@playwright/test";

const post = {
  slug: "release-notes", title: "Release notes", kind: "blog", summary: "A fictional release.",
  projectSlug: "hamnevesht", published: true, audioUrl: "https://example.org/notes.mp3",
  body: [
    "## گزارش",
    "vhouse برای برنامه‌نویسان فارسی‌زبان مفید است، نسخهٔ ۲.۰!\nخط دوم",
    "English text with فارسی.",
    "- گزینهٔ یک\n- English item",
    "> [منبع](https://example.org/notes)",
    "```js\n" + "example".repeat(50) + "\n```",
  ].join("\n\n"),
};

let staffContext: APIRequestContext | undefined;
let mcpToken: string | undefined;
let mcpKeyId: string | undefined;
let checkedDirectBlock = false;

test.beforeAll(async ({ playwright, baseURL }) => {
  staffContext = await playwright.request.newContext({ baseURL });
  const login = await staffContext.post("/api/auth/login", {
    data: { email: "maker@vhouse.local", password: "VHouse-demo-2026" },
  });
  await expect(login).toBeOK();
  const key = await staffContext.post("/api/agent/api-keys", { data: { name: "e2e-blog-suite", allowAdmin: true } });
  await expect(key).toBeOK();
  const created = await key.json();
  mcpToken = created.token;
  mcpKeyId = created.id;
});

test.afterAll(async () => {
  if (staffContext && mcpKeyId) {
    await staffContext.delete(`/api/agent/api-keys/${encodeURIComponent(mcpKeyId)}`);
  }
  await staffContext?.dispose();
  staffContext = undefined;
  mcpToken = undefined;
  mcpKeyId = undefined;
});

// Next fetches the article on the server. Publish through a separate session so the browser stays anonymous.
async function publish(changes: Partial<typeof post> & { premium?: boolean } = {}) {
  const api = staffContext!;
  const payload = { ...post, ...changes };
  if (payload.kind !== "blog" || !payload.published) {
    const saved = await api.post("/api/admin/articles", { data: payload });
    await expect(saved).toBeOK();
    return;
  }
  if (!checkedDirectBlock) {
    const blocked = await api.post("/api/admin/articles", { data: payload });
    expect(blocked.status()).toBe(403);
    checkedDirectBlock = true;
  }
  const mcp = await api.post("/api/mcp", {
    headers: {
      Authorization: `Bearer ${mcpToken}`,
      Accept: "application/json, text/event-stream",
    },
    data: {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "admin_save_article", arguments: payload },
    },
  });
  await expect(mcp).toBeOK();
  const raw = await mcp.text();
  const line = raw.split(/\r?\n/).find(entry => entry.startsWith("data:"))?.slice(5).trim() ?? raw;
  const rpc = JSON.parse(line);
  expect(rpc.error).toBeUndefined();
  expect(rpc.result?.isError).not.toBe(true);
}

test("blog direction, line breaks and localized navigation at phone width", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await publish();
  for (const prefix of ["", "/en"]) {
    const response = await page.goto(`${prefix}/blog/release-notes`);
    expect((await response!.text()).includes('<h2 dir="rtl">گزارش</h2>')).toBe(true);
    await expect(page.locator('meta[property="og:type"]')).toHaveAttribute("content", "article");
    const schema = await page.locator('main script[type="application/ld+json"]').textContent();
    expect(JSON.parse(schema!)).toMatchObject({ "@type": "BlogPosting", headline: post.title });
    const article = page.locator("main article");
    await expect(article.locator("h2")).toHaveText("گزارش");
    await expect(article.locator("p").first()).toHaveCSS("direction", "rtl");
    await expect(article.locator("p br")).toHaveCount(1);
    await expect(article.locator("p").nth(1)).toHaveCSS("direction", "ltr");
    await expect(article.locator("li").first()).toHaveCSS("direction", "rtl");
    await expect(article.locator("li").last()).toHaveCSS("direction", "ltr");
    await expect(article.locator("blockquote")).toHaveCSS("direction", "rtl");
    await expect(article.locator("a")).toHaveAttribute("href", "https://example.org/notes");
    await expect(article.locator("pre")).toHaveCSS("direction", "ltr");
    await expect(article.getByRole("button", { name: prefix ? "Copy code" : "کپی کد" })).toBeVisible();
    await expect(page.getByText("علی رضایی", { exact: true })).toBeVisible();
    await expect(page.locator("main audio")).toHaveAttribute("src", post.audioUrl);
    await expect(page.locator(`main a[href="${prefix}/blog"]`)).toBeVisible();
    await expect(page.locator(`main a[href="${prefix}/projects/hamnevesht"]`)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  }
});

test("public task lists align one read-only checkbox with each Persian or English label", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await publish({ slug: "task-list", body: "- [x] **بررسی شد**\n- [ ] **Check again**\n- Ordinary item" });
  await page.goto("/blog/task-list");
  const items = page.locator("main article li");
  await expect(items.last()).toHaveCSS("list-style-type", "disc");
  for (const [index, dir] of ["rtl", "ltr"].entries()) {
    const item = items.nth(index);
    const box = item.getByRole("checkbox");
    await expect(box).toBeDisabled();
    await expect(box).toBeChecked({ checked: index === 0 });
    await expect(item).toHaveCSS("direction", dir);
    await expect(item).toHaveCSS("list-style-type", "none");
    const mark = (await box.boundingBox())!;
    const label = (await item.locator("strong").boundingBox())!;
    expect(Math.abs(mark.y + mark.height / 2 - label.y - label.height / 2)).toBeLessThan(4);
    expect(dir === "rtl" ? mark.x - label.x - label.width : label.x - mark.x - mark.width).toBeGreaterThan(0);
  }
});

test("blog code keeps its text, switches colors and copies only the selected block", async ({ page }) => {
  const source = 'const text = "<b>می‌نویسم</b>";\n\n  // مثال  ';
  const body = ["```js\n" + source + "\n```", "```unknown\nsecond\n```", "Inline `example`."].join("\n\n");
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (text: string) => { document.body.dataset.copied = text; } },
    });
  });
  await publish({ slug: "code-sample", body });
  await page.goto("/en/blog/code-sample");
  const article = page.locator("main article");
  const blocks = article.locator("figure");
  await expect(blocks).toHaveCount(2);
  const code = blocks.first().locator("code");
  const keyword = code.locator("span").first();
  await expect(keyword).toBeVisible({ timeout: 15000 });
  expect(await code.textContent()).toBe(source);
  await expect(code.locator("b")).toHaveCount(0);
  await expect(blocks.last().locator("code")).toHaveText("second");
  await expect(blocks.last().locator("code span")).toHaveCount(0);
  const dark = await keyword.evaluate(el => getComputedStyle(el).color);
  await page.evaluate(() => { document.documentElement.dataset.theme = "light"; });
  await expect(keyword).not.toHaveCSS("color", dark);
  expect(await code.textContent()).toBe(source);
  await blocks.first().getByRole("button", { name: "Copy code" }).press("Enter");
  await expect(blocks.first().getByRole("button")).toHaveAccessibleName("Copied");
  expect(await page.locator("body").getAttribute("data-copied")).toBe(source);
  await blocks.last().getByRole("button", { name: "Copy code" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-copied", "second");
});

test("denied clipboard access leaves the code available to copy manually", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async () => { throw new Error("Denied"); } },
    });
  });
  await publish({ slug: "manual-copy" });
  await page.goto("/en/blog/manual-copy");
  const block = page.locator("main article figure");
  await block.getByRole("button", { name: "Copy code" }).click();
  await expect(block.getByRole("alert")).toContainText("Select and copy");
  await expect(block.locator("code")).toHaveText("example".repeat(50));
});

test("shared article routes keep non-blog content literal and locked bodies hidden", async ({ page, request }) => {
  await publish({ slug: "plain-story", kind: "story" });
  for (const section of ["stories", "blog"]) {
    await page.goto(`/${section}/plain-story`);
    await expect(page.locator("main article")).toContainText("## گزارش");
    await expect(page.locator("main article h2")).toHaveCount(0);
    await expect(page.locator("main audio")).toHaveAttribute("src", post.audioUrl);
    await expect(page.locator('main script[type="application/ld+json"]')).toHaveCount(0);
  }

  await publish({ slug: "locked", premium: true });
  for (const route of ["/en/blog/locked", "/en/stories/locked"]) {
    const response = await page.goto(route);
    expect(await response!.text()).not.toMatch(/English text with|notes\.mp3/);
    await expect(page.locator('main a[href="/en/plus"]')).toBeVisible();
    await expect(page.locator("main article, main audio")).toHaveCount(0);
  }

  await publish({ slug: "alias-blog" });
  await page.goto("/en/stories/alias-blog");
  await expect(page.locator("main article h2")).toHaveText("گزارش");
  await expect(page.locator("main article a")).toHaveAttribute("href", "https://example.org/notes");

  await publish({ slug: "private-draft-blog", published: false });
  const hiddenBlog = await page.goto("/en/blog/private-draft-blog");
  expect(await hiddenBlog!.text()).not.toMatch(/English text with|notes\.mp3/);
  await expect(page.getByRole("heading", { name: "Page not found." })).toBeVisible();
  await page.goto("/en/stories/private-draft-blog");
  await expect(page.getByText("Article not found.")).toBeVisible();

  const sitemap = await request.get("/sitemap.xml");
  await expect(sitemap).toBeOK();
  const sitemapXml = await sitemap.text();
  expect(sitemapXml).toContain("/blog/alias-blog");
  expect(sitemapXml).toContain("/stories/plain-story");
  expect(sitemapXml).not.toContain("private-draft-blog");
});
