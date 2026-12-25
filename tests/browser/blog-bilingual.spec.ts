import { expect, test, type Page } from "@playwright/test";

const persian = "vhouse برای برنامه‌نویسان فارسی‌زبان مفید است، نسخهٔ ۲.۰!";
const english = "An English paragraph with فارسی.";
const source = [
  "## گزارش امروز", persian, english, "### Details",
  "- اولین مورد\n- English item", "1. First\n2. دومین مورد",
  "> [سلام](https://example.org/very-long-english-url) `const longEnglishCode = true`",
  "```js\n'فارسی'\n```", "Hi تو",
].join("\n\n");

async function open(page: Page, body = source, locale = "/en") {
  await page.route("**/api/me/blogs/mixed", route => route.fulfill({ json: {
    id: "mixed", revision: 1, status: "draft", title: persian, summary: english, body, updatedAt: "2026-12-17",
  } }));
  await page.goto(locale + "/dashboard/blogs/mixed/edit");
  const editor = page.locator(".ProseMirror");
  await expect(editor).toBeVisible({ timeout: 15000 });
  return editor;
}

test.describe("block order", () => {
  test.use({ hasTouch: true, viewport: { width: 320, height: 740 } });

  test("keyboard and touch move the current block as a single undoable edit", async ({ page }) => {
    const editor = await open(page, [persian, english, "## Heading"].join("\n\n"));
    await editor.locator("p").nth(1).tap();
    await page.keyboard.press("End");
    await page.keyboard.press("Alt+ArrowUp");
    await expect(editor.locator("p").first()).toHaveText(english);
    await page.keyboard.insertText("!");
    await expect(editor.locator("p").first()).toHaveText(english + "!");
    await page.getByRole("button", { name: "Move block down" }).tap();
    await expect(editor.locator("p").first()).toHaveText(persian);
    await page.keyboard.press("Control+z");
    await expect(editor.locator("p").first()).toHaveText(english + "!");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  });
});

test("long drafts scroll inside the body without moving the page", async ({ page }) => {
  const editor = await open(page, Array(40).fill(persian).join("\n\n"), "");
  await editor.evaluate(el => el.scrollIntoView({ block: "center" }));
  const height = await editor.evaluate(el => el.clientHeight);
  expect(height).toBeLessThan(page.viewportSize()!.height);
  const pageTop = await page.evaluate(() => scrollY);
  await editor.hover();
  await page.mouse.wheel(0, 350);
  await expect.poll(() => editor.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  await editor.focus();
  await page.keyboard.press("Control+End");
  await page.keyboard.press("Enter");
  await page.keyboard.insertText(english);
  await expect(editor.locator("p").last()).toBeInViewport();
  expect(await editor.evaluate(el => el.clientHeight)).toBe(height);
  expect(await page.evaluate(() => scrollY)).toBe(pageTop);
});

test("scrolling under a stationary pointer moves the add button to the visible block", async ({ page }) => {
  const editor = await open(page, Array(20).fill([persian, english]).flat().join("\n\n"), "");
  await editor.evaluate(el => el.scrollIntoView({ block: "center" }));
  const first = editor.locator("p").first();
  await first.hover();
  const add = page.locator(".milkdown-block-handle[data-show=true] .add");
  const { left, right, height } = await first.evaluate(el => el.getBoundingClientRect().toJSON());
  await expect.poll(() => add.evaluate(el => el.getBoundingClientRect().left)).toBeGreaterThan(right);
  await page.mouse.wheel(0, height);
  await expect.poll(() => add.evaluate(el => el.getBoundingClientRect().right)).toBeLessThan(left);
  await add.click();
  await expect(editor.locator("p").nth(2)).toBeEmpty();
});

for (const [dir, first, second] of [["rtl", persian, english], ["ltr", english, persian]] as const) {
  test(`adding a block after ${dir} text keeps the menu on the same side`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const editor = await open(page, first + "\n\n" + second, "");
    const paragraph = editor.locator("p").first();
    await editor.evaluate(el => el.scrollIntoView({ block: "center" }));
    await paragraph.hover();
    const add = page.locator(".milkdown-block-handle[data-show=true] .add");
    await add.click();
    const menu = page.locator(".milkdown-slash-menu");
    await expect(menu).toBeVisible();
    const edge = (el: Element) => {
      const { left, right } = el.getBoundingClientRect();
      return { rtl: right, ltr: left };
    };
    const origin = (await paragraph.evaluate(edge))[dir];
    await expect.poll(async () => Math.abs((await menu.evaluate(edge))[dir] - origin)).toBeLessThan(5);
    await page.keyboard.press("Escape");
    await page.keyboard.insertText(second);
    await expect(editor.locator("p").nth(1)).toHaveAttribute("dir", dir === "rtl" ? "ltr" : "rtl");
  });
}

test("a task list added from the Persian menu stays editable between paragraphs", async ({ page }) => {
  const editor = await open(page, [persian, english].join("\n\n"), "");
  await editor.evaluate(el => el.scrollIntoView({ block: "center" }));
  await editor.locator("p").first().hover();
  await page.locator(".milkdown-block-handle[data-show=true] .add").click();
  const menu = page.locator(".milkdown-slash-menu");
  await menu.getByText("فهرست کارها", { exact: true }).click();
  await expect(editor.locator(".label.unchecked")).toBeVisible();
  const body = page.locator('[name="body"]');
  await expect(body).toHaveValue(/\[ \]/);
  await expect(body).not.toHaveValue(/<br/i);
  await page.keyboard.insertText("آزمایش دوباره");
  await editor.locator(".label.unchecked").click();
  await expect(editor.locator(".label.checked")).toBeVisible();
  await expect(body).toHaveValue(/\[x\] آزمایش دوباره/);
  await expect(editor.locator("p")).toHaveText([persian, "آزمایش دوباره", english]);
});

test("task lists from the slash menu keep checked and unchecked items after saving", async ({ page }) => {
  await expect(await page.request.post("/api/auth/login", {
    data: { email: "maker@vhouse.local", password: "VHouse-demo-2026" },
  })).toBeOK();
  await page.goto("/en/dashboard/blogs/new");
  await page.getByLabel("Title", { exact: true }).fill("Task list draft");
  await page.getByLabel("Summary", { exact: true }).fill(english);
  const editor = page.locator(".ProseMirror");
  await editor.focus();
  await page.keyboard.insertText("/");
  await page.locator(".milkdown-slash-menu").getByText("Task list", { exact: true }).click();
  await page.keyboard.insertText("First task");
  await page.keyboard.press("Enter");
  await expect(editor.locator(".label.unchecked")).toHaveCount(2);
  await page.keyboard.press("Shift+Enter");
  await expect(editor).toBeFocused();
  await page.keyboard.press("Backspace");
  await page.keyboard.insertText("کار دوم");
  await editor.locator(".label.unchecked").first().click();
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page).toHaveURL(/\/edit$/);
  await page.reload();
  await expect(editor.locator("li").filter({ has: page.locator(".label.checked") })).toHaveText("First task");
  await expect(editor.locator("li").filter({ has: page.locator(".label.unchecked") })).toHaveText("کار دوم");
});

test("the Persian block menu fits above or below the caret on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  const editor = await open(page, [persian, english, persian].join("\n\n"), "");
  await editor.evaluate(el => el.scrollIntoView({ block: "center" }));
  await editor.locator("p").last().hover();
  await page.locator(".milkdown-block-handle[data-show=true] .add").click();
  const menu = page.locator(".milkdown-slash-menu");
  await expect(menu).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(editor).toBeFocused();
});

test("saved bilingual drafts show one marker per item and keep idle tools out of the text", async ({ page }) => {
  const editor = await open(page, source + "\n\n| Product | Price |\n| --- | --- |\n| ویژه | 123 |", "");
  await expect(page.locator(".milkdown-toolbar")).toBeHidden();
  await expect(page.locator(".milkdown-link-edit")).toBeHidden();
  await expect(page.locator(".milkdown-block-handle")).toHaveCSS("position", "absolute");
  await expect(editor.getByRole("table")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const code = editor.locator(".milkdown-code-block");
  await code.scrollIntoViewIfNeeded();
  await expect(code.locator(".tools")).toHaveCSS("display", "flex");
  const items = editor.locator("li");
  await expect(items).toHaveCount(4);
  for (const item of await items.all()) {
    await expect(item).toHaveCSS("display", "flex");
    await expect(item.locator(".label-wrapper")).toBeVisible();
  }
});

test("narrow Persian drafts keep mixed lists, quote borders and block handles inside the viewport", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const editor = await open(page, source + "\n\n> English quote", "");
  const markerSides = await editor.locator("li").evaluateAll(items => items.map(item => {
    const marker = item.querySelector(".label-wrapper")!.getBoundingClientRect();
    const text = item.querySelector("p")!.getBoundingClientRect();
    return marker.right <= text.left ? "left" : marker.left >= text.right ? "right" : "overlap";
  }));
  expect(markerSides).toEqual(["right", "left", "left", "right"]);
  for (const quote of await editor.locator("blockquote").all()) {
    await expect(quote).toHaveCSS("border-inline-start-style", "solid");
    await expect(quote).toHaveCSS("padding-inline-end", "0px");
    await expect(quote).toHaveCSS("content", "none", { pseudo: "before" });
  }
  for (const paragraph of [editor.locator(":scope > p").first(), editor.locator(":scope > p").nth(1)]) {
    await paragraph.hover();
    const handle = page.locator(".milkdown-block-handle");
    await expect(handle).toHaveAttribute("data-show", "true");
    await expect(handle).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  }
  await editor.locator(".milkdown-code-block").scrollIntoViewIfNeeded();
  await expect(editor.locator(".copy-button")).toHaveCSS("opacity", "1");
});

test("changing theme keeps edits and updates the code block and list markers", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const editor = await open(page, "Start\n\n- مورد\n\n```js\nconst answer = 42\n```");
  const paragraph = editor.locator(":scope > p").first();
  await paragraph.click();
  await page.keyboard.press("End");
  await page.keyboard.insertText(" here");
  const code = editor.locator(".cm-editor");
  await expect(code).toBeVisible();
  const dark = await code.evaluate(el => getComputedStyle(el).backgroundColor);
  await page.getByRole("button", { name: "Appearance" }).click();
  await expect(code).not.toHaveCSS("background-color", dark);
  await expect(paragraph).toHaveText("Start here");
  await editor.focus();
  await page.keyboard.press("Control+z");
  await expect(paragraph).toHaveText("Start");
  const marker = editor.locator(".label-wrapper");
  const muted = await marker.evaluate(el => getComputedStyle(el).getPropertyValue("--muted").trim());
  expect(await marker.evaluate(el => getComputedStyle(el).getPropertyValue("--crepe-color-outline").trim())).toBe(muted);
});

test("Crepe exposes its default tools except math", async ({ page }) => {
  const editor = await open(page, "Start");
  await editor.click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.insertText("/");
  const menu = page.locator(".milkdown-slash-menu");
  await expect(menu).toBeVisible();
  for (const label of ["Heading 1", "Heading 2", "Heading 3", "Heading 4", "Heading 5", "Heading 6", "Divider", "Task list", "Code block", "Table"]) {
    await expect(menu.getByText(label, { exact: true })).toBeVisible();
  }
  await expect(menu.getByText("Math", { exact: true })).toHaveCount(0);
  await expect(menu.getByText("Image", { exact: true })).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await editor.click();
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText("Start");
  const paragraph = editor.locator(":scope > p").first();
  await paragraph.selectText();
  const toolbar = page.locator(".milkdown-toolbar");
  await expect(toolbar).toBeVisible();
  const bold = toolbar.getByRole("button", { name: "Bold" });
  await expect(toolbar.getByRole("button", { name: "Strikethrough" })).toBeVisible();
  await bold.click();
  await expect(paragraph.locator("strong")).toHaveText("Start");
});

test("Crepe formatting, undo, link editing and direction preserve mixed content", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const editor = await open(page, `## گزارش\n\n${persian}\n\n${english}\n\n- اولین مورد\n- English item\n\n> [پیوند](https://example.org/docs) \`EnglishCode\``);
  await expect(editor.locator(":scope > h2")).toHaveAttribute("dir", "rtl");
  await expect(editor.locator(":scope > p").nth(1)).toHaveAttribute("dir", "ltr");
  await expect(editor.locator("li").first().locator("xpath=.." )).toHaveAttribute("dir", "rtl");
  await expect(editor.locator("li").last().locator("xpath=.." )).toHaveAttribute("dir", "ltr");
  await expect(editor.locator("code")).toHaveCSS("direction", "ltr");
  await expect(page.getByLabel("Title", { exact: true })).toHaveAttribute("dir", "rtl");

  const prose = editor.locator(":scope > p").first();
  await prose.selectText();
  const toolbar = page.locator(".milkdown-toolbar");
  await expect(toolbar.getByRole("button", { name: "Bold" })).toBeVisible();
  await toolbar.getByRole("button", { name: "Bold" }).click();
  await expect(prose.locator("strong")).toHaveText(persian);
  await page.keyboard.press("Control+z");
  await expect(prose.locator("strong")).toHaveCount(0);
  await page.keyboard.press("Control+Shift+z");
  await expect(prose.locator("strong")).toHaveText(persian);

  const link = editor.locator("a");
  await link.click();
  const linkTooltip = page.locator(".milkdown-link-preview");
  await expect(linkTooltip).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("plain-text paste, composition and a locale switch preserve the active document", async ({ page, context }) => {
  const editor = await open(page, "app");
  await editor.click();
  await page.keyboard.press("End");
  const cdp = await context.newCDPSession(page);
  const word = " می‌نویسم";
  await cdp.send("Input.imeSetComposition", { text: word, selectionStart: word.length, selectionEnd: word.length });
  await cdp.send("Input.insertText", { text: word });
  await expect(editor.locator("p")).toHaveText("app" + word);
  await expect(editor.locator("p")).toHaveAttribute("dir", "rtl");
  await page.keyboard.press("Control+z");
  await expect(editor.locator("p")).toHaveAttribute("dir", "ltr");
  await page.keyboard.press("Control+Shift+z");
  await expect(editor.locator("p")).toHaveText("app" + word);
  await page.keyboard.press("Control+a");
  await editor.evaluate((el, text) => {
    const data = new DataTransfer();
    data.setData("text/plain", text);
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }, persian);
  await expect(editor.locator("p")).toHaveText(persian);
  await page.keyboard.press("Control+Home");
  await page.keyboard.press("Control+Shift+ArrowRight");
  const selected = await page.evaluate(() => window.getSelection()?.toString());
  expect(selected).toBeTruthy();
  await page.getByRole("button", { name: "Language", exact: true }).click();
  await page.getByRole("menuitemradio", { name: "فارسی" }).click();
  await expect(editor.locator("p")).toHaveText(persian);
  await expect(editor).toBeFocused();
  await expect.poll(() => page.evaluate(() => window.getSelection()?.toString())).toBe(selected);
});

test("Crepe tool labels follow the Persian interface", async ({ page }) => {
  const editor = await open(page, persian, "");
  await editor.locator(":scope > p").first().selectText();
  const toolbar = page.locator(".milkdown-toolbar");
  await expect(toolbar.getByRole("button", { name: "پررنگ" })).toBeVisible();
  await expect(toolbar.getByRole("button", { name: "خط‌خورده" })).toBeVisible();
});

test("mobile drafts preserve Persian punctuation, half-spaces and line breaks", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await expect(await page.request.post("/api/auth/login", {
    data: { email: "maker@vhouse.local", password: "VHouse-demo-2026" },
  })).toBeOK();
  await page.goto("/en/dashboard/blogs/new");
  await page.getByLabel("Title", { exact: true }).fill(persian);
  await page.getByLabel("Summary", { exact: true }).fill(english);
  const editor = page.locator(".ProseMirror");
  await editor.focus();
  await page.keyboard.insertText(persian);
  await page.keyboard.press("Enter");
  await page.keyboard.insertText("خط نخست");
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.insertText("خط دوم");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page).toHaveURL(/\/edit$/);
  await page.reload();
  await expect(editor.locator("p").first()).toHaveText(persian);
  await expect(editor.locator("p").last()).toHaveText("خط نخست\nخط دوم", { useInnerText: true });
  await expect(editor.locator("br")).toHaveCount(1);
});
