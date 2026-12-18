import { expect, test } from "@playwright/test";

const source = [
  "## عنوان", "### Details", "خط نخست\nخط دوم", "**strong** and _italic_ and `code`",
  "- one\n- two", "1. item", "> quote", "[link](https://example.org)", "```js\nalert(1)\n```",
].join("\n\n");

test.beforeEach(async ({ page }) => {
  await page.route("**/api/me/blogs/sample", route => route.fulfill({ json: {
    id: "sample", revision: 3, title: "Example", summary: "A summary", body: source,
    updatedAt: "2026-12-17", status: "draft",
  } }));
});

test("visual editor preserves untouched source and serializes edits immediately", async ({ page }) => {
  await page.goto("/en/dashboard/blogs/sample/edit");
  const editor = page.locator(".ProseMirror");
  await expect(editor).toBeVisible({ timeout: 15000 });
  for (const tag of ["h2", "h3", "strong", "em", "ul", "ol", "blockquote", "code", "pre", "a"]) {
    await expect(editor.locator(tag).first()).toBeVisible();
  }
  await expect(editor.locator("p").filter({ hasText: "نخست" }).locator("br")).toHaveCount(1);
  const body = page.locator('[name="body"]');
  await expect(body).toHaveValue(source);
  await page.getByLabel("Title", { exact: true }).fill("New title");
  const request = page.waitForRequest(req => req.method() === "PATCH");
  await page.getByRole("button", { name: "Save draft" }).click();
  expect((await request).postDataJSON()).not.toHaveProperty("body");
  await expect(page.getByText("Draft saved.")).toBeVisible();
  await editor.locator("h2").click();
  await page.keyboard.press("End");
  await page.keyboard.insertText(" edited");
  await expect(body).toHaveValue(/edited/);
  await page.keyboard.press("Control+z");
  await expect(body).toHaveValue(source);
  await page.keyboard.press("Control+Shift+z");
  await expect(body).toHaveValue(/edited/);
  await editor.locator("p").filter({ hasText: "نخست" }).click();
  await page.keyboard.press("End");
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.insertText("after");
  await expect(body).toHaveValue(/\nafter/);
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.insertText("end");
  await expect(body).not.toHaveValue(/<br/i);
  await expect(body).toHaveValue(/end/);
});

test("Backspace removes typed text from saved Persian and English headings", async ({ page }) => {
  await page.goto("/dashboard/blogs/sample/edit");
  for (const [tag, original, added] of [["h2", "عنوان", "جدید"], ["h3", "Details", "more"]]) {
    const heading = page.locator(`.ProseMirror ${tag}`);
    await heading.click({ timeout: 15000 });
    await page.keyboard.press("End");
    await page.keyboard.insertText(added);
    await expect(heading).toHaveText(original + added);
    for (const _ of added) await page.keyboard.press("Backspace");
    await expect(heading).toHaveText(original);
  }
  await expect(page.locator('[name="body"]')).toHaveValue(source);
});

test("paste and drop never import rich HTML or load resources", async ({ page }) => {
  const requests: string[] = [];
  await page.route("https://example.invalid/**", route => {
    requests.push(route.request().url());
    return route.abort();
  });
  await page.goto("/en/dashboard/blogs/sample/edit");
  const editor = page.locator(".ProseMirror");
  await editor.locator("h2").click({ timeout: 15000 });
  await editor.evaluate(element => {
    const transfer = new DataTransfer();
    transfer.setData("text/html", '<img src="https://example.invalid/injected"><b>rich</b>');
    transfer.setData("text/plain", "plain");
    element.dispatchEvent(new ClipboardEvent("paste", { clipboardData: transfer, bubbles: true, cancelable: true }));
    element.dispatchEvent(new DragEvent("drop", { dataTransfer: transfer, bubbles: true, cancelable: true }));
  });
  await expect(editor).toContainText("plain");
  await expect(editor.locator("img,script,b")).toHaveCount(0);
  await expect(page.locator('[name="body"]')).not.toHaveValue(/injected|rich/);
  expect(requests).toEqual([]);
});

test("title-only saves preserve CRLF and Crepe recognizes both H1 and H2", async ({ page }) => {
  await page.route("**/api/me/blogs/sample", route => route.fulfill({ json: {
    id: "sample", revision: 3, title: "Example", status: "draft", updatedAt: "2026-12-17",
    body: "first\r\nsecond",
  } }));
  await page.goto("/en/dashboard/blogs/sample/edit");
  await page.getByLabel("Title", { exact: true }).fill("New title");
  const request = page.waitForRequest(req => req.method() === "PATCH");
  await page.getByRole("button", { name: "Save draft" }).click();
  expect.soft((await request).postDataJSON()).not.toHaveProperty("body");
  await expect(page.getByText("Draft saved.")).toBeVisible();
  const editor = page.locator(".ProseMirror");
  await editor.click();
  await page.keyboard.press("Control+End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("# title");
  await expect(editor.locator("h1")).toHaveText("title");
  await page.keyboard.press("Enter");
  await page.keyboard.type("## Heading");
  await expect(editor.locator("h2")).toHaveText("Heading");
});

test("legacy HTML stays inert and requires explicit replacement", async ({ page }) => {
  await page.route("**/api/me/blogs/sample", route => route.fulfill({ json: {
    id: "sample", revision: 3, title: "Example", status: "draft", updatedAt: "2026-12-17",
    body: "<img src=x>old text",
  } }));
  await page.goto("/en/dashboard/blogs/sample/edit");
  await expect(page.getByText("<img src=x>old text", { exact: true }).filter({ visible: true })).toHaveCount(1);
  await expect(page.locator("form img")).toHaveCount(0);
  await page.getByRole("button", { name: "Replace unsupported text" }).click({ timeout: 5000 });
  await expect(page.locator(".ProseMirror")).toBeVisible();
});

test("public pages skip the editor and failed assets keep the original draft", async ({ page }) => {
  let blocked = 0;
  await page.route(/milkdown.*\.js/, route => {
    blocked++;
    return route.abort();
  });
  await page.goto("/en/blog");
  await expect(page.getByRole("searchbox").first()).toBeVisible();
  expect(blocked).toBe(0);
  await page.goto("/en/dashboard/blogs/sample/edit");
  await expect(page.getByText("Could not open the editor.")).toBeVisible({ timeout: 12000 });
  expect(blocked).toBeGreaterThan(0);
  await expect(page.locator('[name="body"]')).toHaveValue(source);
  await expect(page.getByRole("button", { name: "Save draft" })).toBeDisabled();
  await page.unroute(/milkdown.*\.js/);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator(".ProseMirror h2")).toHaveText("عنوان");
});
