import { expect, test, type Page } from "@playwright/test";

async function open(page: Page, body = "") {
  await page.route("**/api/me/blogs/import", route => route.fulfill({ json: {
    id: "import", revision: 1, status: "draft", title: "Import", summary: "Markdown import test", body,
    createdAt: "2026-12-17", updatedAt: "2026-12-17",
  } }));
  await page.goto("/en/dashboard/blogs/import/edit");
  const editor = page.locator(".ProseMirror");
  await expect(editor).toBeVisible({ timeout: 15000 });
  return editor;
}

const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWNoUHAAAAIEAOHwwlK7AAAAAElFTkSuQmCC", "base64");

async function mockImageUploads(page: Page, failFirst = false) {
  let uploads = 0;
  await page.route("**/api/me/blog-images", async route => {
    uploads++;
    const body = JSON.parse(route.request().postData() ?? "{}") as { data?: string };
    expect(body.data).toMatch(/^[A-Za-z0-9+/]+=*$/);
    if (failFirst && uploads === 1) return route.fulfill({ status: 400, json: { message: "Image rejected." } });
    const id = uploads === 1 || failFirst ? "localimage12345678" : "replacement12345678";
    return route.fulfill({ status: 201, json: { id, width: 1, height: 1, url: "/api/blog-images/" + id } });
  });
  await page.route("**/api/blog-images/*", route => route.fulfill({
    status: 200, contentType: "image/png", body: png,
  }));
  return () => uploads;
}

test("Markdown paste inserts editable GFM blocks in one undo step", async ({ page }) => {
  const editor = await open(page);
  await editor.focus();
  const markdown = ["## Imported", "**bold** and ~~removed~~", "- [x] done", "| A | B |\n| - | - |\n| 1 | 2 |"].join("\n\n");
  await editor.evaluate((element, text) => {
    const data = new DataTransfer();
    data.setData("text/plain", text);
    element.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }, markdown);
  await expect(editor.locator("h2")).toHaveText("Imported");
  await expect(editor.locator("strong")).toHaveText("bold");
  await expect(editor.locator("del")).toHaveText("removed");
  await expect(editor.locator(".milkdown-list-item-block .label.checked")).toHaveCount(1);
  await expect(editor.locator("th")).toHaveText(["A", "B"]);
  await expect(editor.locator("td")).toHaveText(["1", "2"]);
  await page.keyboard.press("Control+z");
  await expect(editor.locator("h2")).toHaveCount(0);
  await expect(editor.locator("strong")).toHaveCount(0);
});

test("UTF-8 Markdown files import through the same validated path", async ({ page }) => {
  const editor = await open(page, "Start");
  await page.getByLabel("Import Markdown file").setInputFiles({
    name: "draft.md",
    mimeType: "text/markdown",
    buffer: Buffer.from("## File import\n\n- [ ] edit me", "utf8"),
  });
  await expect(editor.locator("h2")).toHaveText("File import");
  await expect(editor.locator(".milkdown-list-item-block .label.unchecked")).toHaveCount(1);
  await expect(page.getByRole("status")).toHaveText("Markdown imported.");

  await page.getByLabel("Import Markdown file").setInputFiles({
    name: "invalid.md",
    mimeType: "text/markdown",
    buffer: Buffer.from([0xc3, 0x28]),
  });
  await expect(page.getByRole("status")).toHaveText("Import failed. The draft text is unchanged.");
  await expect(editor.locator("h2")).toHaveText("File import");
});

test("an import that would push the complete draft over the limit leaves it unchanged", async ({ page }) => {
  const editor = await open(page, "x".repeat(11995));
  await page.getByLabel("Import Markdown file").setInputFiles({
    name: "more.md", mimeType: "text/markdown", buffer: Buffer.from("## Extra words"),
  });
  await expect(page.getByRole("status")).toHaveText("Import failed. The draft text is unchanged.");
  await expect(editor.locator("h2")).toHaveCount(0);
  await expect(page.locator('[name="body"]')).toHaveValue("x".repeat(11995));
});

test("external Markdown images wait for local copies and retry failed uploads", async ({ page }) => {
  const uploads = await mockImageUploads(page, true);
  const externalRequests: string[] = [];
  page.on("request", request => {
    if (request.url().startsWith("https://images.example/")) externalRequests.push(request.url());
  });
  const editor = await open(page, "Start");
  const source = "## Imported image\n\n![Maker photo](https://images.example/photo.png)";
  await editor.evaluate((element, text) => {
    const data = new DataTransfer();
    data.setData("text/plain", text);
    element.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }, source);

  await expect(page.getByRole("group", { name: "Local image copies" })).toBeVisible();
  await expect(editor.locator(".milkdown-image-block img, .milkdown-image-inline img")).toHaveCount(0);
  await expect(editor.locator("p")).toHaveText("Start");
  expect(externalRequests).toEqual([]);

  const copies = page.getByLabel("Choose local image copies");
  await copies.setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: png });
  await expect(page.getByRole("status")).toHaveText("Image upload failed. Try another file.");
  await expect(editor.locator(".milkdown-image-block img, .milkdown-image-inline img")).toHaveCount(0);
  await copies.setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: png });
  await expect(editor.locator("h2")).toHaveText("Imported image");
  const images = page.locator(".milkdown-image-block img, .milkdown-image-inline img");
  await expect(images).toHaveAttribute("src", "/api/blog-images/localimage12345678");
  await expect(page.getByRole("status")).toHaveText("Markdown imported.");
  expect(uploads()).toBe(2);
  expect(externalRequests).toEqual([]);

  await page.keyboard.press("Control+z");
  await expect(editor.locator("h2")).toHaveCount(0);
  await expect(images).toHaveCount(0);
  await expect(editor.locator("p")).toHaveText("Start");
});

test("Crepe image blocks upload selected files through the vhouse endpoint", async ({ page }) => {
  const uploads = await mockImageUploads(page);
  const editor = await open(page, "Start");
  await editor.click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.insertText("/");
  const menu = page.locator(".milkdown-slash-menu");
  await expect(menu.getByText("Image", { exact: true })).toBeVisible();
  await menu.getByText("Image", { exact: true }).click();
  const block = page.locator(".milkdown-image-block");
  await expect(block).toBeVisible();
  await expect(block.locator("input.link-input-area")).toBeDisabled();
  await block.locator("input[type=file]").setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: png });
  await expect(block.locator("img:not(.ProseMirror-separator)")).toHaveAttribute("src", "/api/blog-images/localimage12345678");
  expect(uploads()).toBe(1);
});

test("pasted image files use the same vhouse uploader", async ({ page }) => {
  const uploads = await mockImageUploads(page);
  const editor = await open(page, "Start");
  await editor.focus();
  await page.keyboard.press("End");
  await editor.evaluate((element, dataUrl) => {
    const data = new DataTransfer();
    const file = new File([Uint8Array.from(atob(dataUrl), char => char.charCodeAt(0))], "pasted.png", { type: "image/png" });
    data.items.add(file);
    element.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }, png.toString("base64"));
  await expect(page.locator(".milkdown-image-block img, .milkdown-image-inline img")).toHaveAttribute("src", "/api/blog-images/localimage12345678");
  expect(uploads()).toBe(1);
});

test("canceling an in-flight local copy keeps the draft unchanged", async ({ page }) => {
  const editor = await open(page, "Start");
  let release!: () => void;
  const waiting = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/me/blog-images", async route => {
    await waiting;
    await route.fulfill({ status: 201, json: { url: "/api/blog-images/localimage12345678" } });
  });
  await page.getByLabel("Import Markdown file").setInputFiles({
    name: "example.md", mimeType: "text/markdown", buffer: Buffer.from("![Screenshot](./screen.png)"),
  });
  const request = page.waitForRequest("**/api/me/blog-images");
  await page.getByLabel("Choose local image copies").setInputFiles({ name: "screen.png", mimeType: "image/png", buffer: png });
  await request;
  const response = page.waitForResponse("**/api/me/blog-images");
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  release();
  await response;
  await expect(page.getByRole("button", { name: "Save draft" })).toBeEnabled();
  await expect(page.getByRole("status")).toHaveText("Markdown import canceled.");
  await expect(editor.locator("img")).toHaveCount(0);
  await expect(page.locator('[name="body"]')).toHaveValue("Start");
});

test("dropped images support alternative text, replacement, removal and undo", async ({ page }) => {
  const uploads = await mockImageUploads(page);
  const editor = await open(page, "Start");
  await editor.evaluate((element, encoded) => {
    const data = new DataTransfer();
    data.items.add(new File([Uint8Array.from(atob(encoded), c => c.charCodeAt(0))], "shot.png", { type: "image/png" }));
    const { x, y } = element.getBoundingClientRect();
    element.dispatchEvent(new DragEvent("drop", { dataTransfer: data, clientX: x + 10, clientY: y + 10, bubbles: true, cancelable: true }));
  }, png.toString("base64"));
  await page.getByText("Image details", { exact: true }).click({ timeout: 5000 });
  await page.getByLabel("Alternative text").fill("صفحه نخست");
  await expect(page.locator('[name="body"]')).toHaveValue(/!\[صفحه نخست\]/);
  await page.getByLabel("Replace image").setInputFiles({ name: "replacement.png", mimeType: "image/png", buffer: png });
  await expect.poll(uploads).toBe(2);
  await expect(page.locator('[name="body"]')).toHaveValue(/replacement12345678/);
  await page.getByRole("button", { name: "Remove image 1" }).click();
  await expect(editor.locator(".milkdown-image-block")).toHaveCount(0);
  await editor.focus();
  await page.keyboard.press("Control+z");
  await expect(editor.locator(".milkdown-image-block img")).toHaveAttribute("alt", "صفحه نخست");
});
