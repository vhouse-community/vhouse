import { expect, test, type Page } from "@playwright/test";

const sample = {
  id: "sample", status: "draft", title: "A title", summary: "A summary", body: "First line",
  projectSlug: "", revision: 3, updatedAt: "2026-12-18",
};

async function signIn(page: Page) {
  await expect(await page.request.post("/api/auth/login", {
    data: { email: "maker@vhouse.local", password: "VHouse-demo-2026" },
  })).toBeOK();
}

test("preview uses the reader without writing and keeps undo before immediate submission", async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 320, height: 740 });
  const writes: string[] = [];
  page.on("request", request => {
    if (request.url().includes("/api/me/blogs") && request.method() !== "GET") writes.push(request.method());
  });
  await page.goto("/en/dashboard/blogs/new");
  await page.getByLabel("Title", { exact: true }).fill("Preview test");
  await page.getByLabel("Summary", { exact: true }).fill("A bilingual draft");
  await page.getByLabel("Related project (optional)").fill("hamnevesht");
  const editor = page.locator(".ProseMirror");
  await editor.click();
  await page.keyboard.type("## Heading");
  await page.keyboard.press("Enter");
  await page.keyboard.insertText("می‌نویسم");
  const preview = page.getByRole("button", { name: "Preview", exact: true });
  await preview.click();
  const dialog = page.getByRole("dialog", { name: "Preview" });
  await expect(dialog.locator("article h2")).toHaveText("Heading");
  await expect(dialog.locator("article p")).toHaveAttribute("dir", "rtl");
  await expect(dialog.getByRole("link")).toHaveAttribute("href", "/en/projects/hamnevesht");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.keyboard.press("Escape");
  await expect(preview).toBeFocused();
  expect(writes).toEqual([]);
  await editor.locator("p").click();
  await page.keyboard.press("Control+z");
  await expect(editor).not.toContainText("می‌نویسم");
  await page.keyboard.press("Control+Shift+z");
  await page.keyboard.press("Control+End");
  await page.keyboard.insertText(" امروز");
  await page.getByRole("button", { name: "Submit for review" }).click();
  await expect(page).toHaveURL(/\/blogs\/[^/]+\/edit$/);
  await expect(page.getByText("Pending review", { exact: true })).toBeVisible();
  await expect(page.locator("article p").filter({ hasText: "می‌نویسم امروز" })).toBeVisible();
  await expect(editor).toHaveCount(0);
  expect(writes).toEqual(["POST", "POST"]);
  await page.getByRole("button", { name: "Withdraw for editing" }).click();
  await expect(editor).toContainText("می‌نویسم امروز");
  await expect(page.getByText("Revision 2", { exact: true })).toBeVisible();
});

test("a pending revision keeps the original live and withdrawal restores editing in Persian", async ({ page }) => {
  await signIn(page);
  const live = async () => (await page.request.get("/api/hub/articles/vhouse-launch-notes")).json();
  const original = await live();
  const created = await page.request.post("/api/me/blogs", { data: { articleId: original.id } });
  await expect(created).toBeOK();
  const { id } = await created.json();
  await page.goto("/dashboard/blogs/" + id + "/edit");
  await page.getByLabel("متن", { exact: true }).fill("متن تازه برای بررسی");
  await page.getByRole("button", { name: "ارسال برای بررسی" }).click();
  await expect(page.getByText("در انتظار بررسی", { exact: true })).toBeVisible();
  await expect(page.locator('a[href="/blog/vhouse-launch-notes"]')).toBeVisible();
  expect((await live()).body).toBe(original.body);
  await page.reload();
  await page.getByRole("button", { name: "پس گرفتن برای ویرایش" }).click();
  await expect(page.locator(".ProseMirror")).toHaveText("متن تازه برای بررسی");
  expect((await live()).body).toBe(original.body);
});

test("session loss and paused submissions keep the saved revision retryable", async ({ page }) => {
  let saves = 0;
  let attempts = 0;
  await page.route("**/api/me/blogs/sample", route => {
    if (route.request().method() === "GET") return route.fulfill({ json: sample });
    if (++saves === 1) return route.fulfill({ status: 401 });
    return route.fulfill({ json: { ...sample, body: route.request().postDataJSON().body.trim(), revision: 4 } });
  });
  await page.route("**/api/me/blogs/sample/submit", route => {
    expect(route.request().postDataJSON()).toEqual({ revision: 4 });
    if (++attempts === 1) return route.fulfill({ status: 503 });
    return route.fulfill({ json: { ...sample, body: "Local edits", revision: 4, status: "pending" } });
  });
  await page.goto("/en/dashboard/blogs/sample/edit");
  const editor = page.locator(".ProseMirror");
  await editor.fill("Local edits");
  const submit = page.getByRole("button", { name: "Submit for review" });
  await submit.click();
  await expect(page.getByRole("link", { name: "Sign in to continue" })).toHaveAttribute("target", "_blank");
  await expect(editor).toHaveText("Local edits");
  await submit.click();
  await expect(page.getByText(/Submissions are temporarily unavailable/)).toBeVisible();
  await expect(editor).toHaveText("Local edits");
  await submit.click();
  await expect(page.getByText("Pending review")).toBeVisible();
  expect(saves).toBe(2);
});

test("conflict shows the newer draft before an explicit choice to keep local text", async ({ page }) => {
  let current = sample;
  await page.route("**/api/me/blogs/sample", route => {
    if (route.request().method() === "GET") return route.fulfill({ json: current });
    const input = route.request().postDataJSON();
    if (input.revision !== current.revision) return route.fulfill({ status: 409 });
    current = { ...current, ...input, body: input.body.trim(), revision: current.revision + 1 };
    return route.fulfill({ json: current });
  });
  await page.goto("/en/dashboard/blogs/sample/edit");
  await page.locator(".ProseMirror").fill("My changes");
  current = { ...sample, revision: 4, body: "Newer changes" };
  const save = page.getByRole("button", { name: "Save draft" });
  await save.click();
  await expect(page.getByText("Newer changes", { exact: true })).toBeVisible();
  await expect(page.locator(".ProseMirror")).toHaveText("My changes");
  await page.getByRole("button", { name: "Keep my edits" }).click();
  expect(current.body).toBe("Newer changes");
  await save.click();
  await expect(page.getByText("Draft saved.")).toBeVisible();
  expect(current.body).toBe("My changes");
  expect(current.revision).toBe(5);
});

test("an incomplete submission stays local and a failed first submission keeps its draft across languages", async ({ page }) => {
  const draft = { ...sample, id: "created", revision: 1 };
  let creations = 0;
  await page.route("**/api/auth/me", route => route.fulfill({ json: { handle: "writer", name: "Writer" } }));
  await page.route("**/api/me/blogs", route => {
    creations++;
    return route.fulfill({ json: draft });
  });
  await page.route("**/api/me/blogs/created/submit", route => route.fulfill({ status: 503 }));
  await page.route("**/api/me/blogs/created", route => route.fulfill({ json: draft }));
  await page.goto("/en/dashboard/blogs/new");
  const submit = page.getByRole("button", { name: "Submit for review" });
  await submit.click();
  await expect(page.getByText("Add a title, summary and body before submitting.")).toBeVisible();
  expect(creations).toBe(0);
  await page.getByLabel("Title", { exact: true }).fill(sample.title);
  await page.getByLabel("Summary", { exact: true }).fill(sample.summary);
  await page.locator(".ProseMirror").fill(sample.body);
  await submit.click();
  await expect(page.getByText(/Submissions are temporarily unavailable/)).toBeVisible();
  await page.locator(".ProseMirror").fill("Still editing");
  await page.getByRole("button", { name: "Language", exact: true }).click();
  await page.getByRole("menuitemradio", { name: "فارسی" }).click();
  await expect(page).toHaveURL(/\/dashboard\/blogs\/created\/edit$/);
  await expect(page.locator(".ProseMirror")).toHaveText("Still editing");
  expect(creations).toBe(1);
});

test("starting a legacy revision shows inert text and requires explicit replacement", async ({ page }) => {
  const body = "<img src=x>legacy body";
  const article = { id: "original", title: "Original", slug: "original", published: true, updatedAt: sample.updatedAt };
  await page.route("**/api/me/blogs", route => {
    const request = route.request();
    if (request.method() === "GET") return route.fulfill({ json: { items: [], articles: [article] } });
    if (!request.postDataJSON().replaceLegacyVersion) {
      return route.fulfill({ status: 400, json: { message: "Unsupported legacy blog body." } });
    }
    expect(request.postDataJSON()).toEqual({ articleId: "original", replaceLegacyVersion: 4 });
    return route.fulfill({ json: sample });
  });
  await page.route("**/api/me/blogs/articles/original/legacy", route => route.fulfill({ json: { body, contentVersion: 4 } }));
  await page.route("**/api/me/blogs/sample", route => route.fulfill({ json: { ...sample, body: "" } }));
  await page.goto("/en/dashboard/blogs");
  await page.getByRole("button", { name: "Start a revision" }).click();
  await expect(page.getByText(body, { exact: true })).toBeVisible();
  await expect(page.locator("article img")).toHaveCount(0);
  await page.getByRole("button", { name: "Replace unsupported text" }).click();
  await expect(page.locator(".ProseMirror")).toHaveText("");
});

test("a write conflict without a newer draft allows retry without discarding text", async ({ page }) => {
  let attempts = 0;
  await page.route("**/api/auth/me", route => route.fulfill({ json: { handle: "writer", name: "Writer" } }));
  await page.route("**/api/me/blogs", route => {
    if (++attempts === 1) return route.fulfill({ status: 409 });
    return route.fulfill({ json: { ...sample, revision: 1 } });
  });
  await page.goto("/en/dashboard/blogs/new");
  await page.locator(".ProseMirror").fill(sample.body);
  const save = page.getByRole("button", { name: "Save draft" });
  await save.click();
  await expect(page.getByText("Changes could not be saved. Try again.")).toBeVisible();
  await expect(save).toBeEnabled();
  await save.click();
  await expect(page.getByText("Draft saved.")).toBeVisible();
  await expect(page.locator(".ProseMirror")).toHaveText(sample.body);
});
