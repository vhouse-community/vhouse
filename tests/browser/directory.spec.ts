import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { expect, test } from "@playwright/test";

// The e2e API never syncs, so these pages are checked in their first-run state.
const pages = ["/tools", "/tools/benchmarks", "/tools/benchmarks?view=features", "/tools/leaderboard", "/tools/models", "/tools/models?view=prices", "/tools/models?view=trending", "/tools/companies", "/tools/skills", "/tools/hardware", "/tools/news"];

for (const width of [320, 1280]) {
  test(`directory pages fit and explain an empty catalog at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const path of pages) {
      await page.goto(path);
      await expect(page.getByRole("navigation", { name: "بخش‌های فهرست هوش مصنوعی" }).locator("[aria-current=page]")).toBeVisible();
      await expect(page.locator("h1")).toHaveCount(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), path).toBe(true);
    }
    await expect(page.getByRole("heading", { name: "این بخش در حال پرشدن است." })).toBeVisible();
  });
}

test("tool search updates the address, focuses with a slash and clears", async ({ page }) => {
  await page.goto("/en/tools");
  const search = page.getByRole("searchbox", { name: "Search tools" });
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Find the right AI tool");
  // The shortcut works once the page has hydrated.
  await expect(async () => {
    await page.locator("body").press("/");
    await expect(search).toBeFocused({ timeout: 500 });
  }).toPass();
  await search.fill("zzzz");
  await expect(page).toHaveURL(/q=zzzz/);
  await expect(page.getByRole("heading", { name: "No tools match these filters." })).toBeVisible();
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(page).not.toHaveURL(/q=/);
});

test("an unknown directory entry shows the not-found page", async ({ page }) => {
  // The app streams a loading state first, so the status is already sent; robots still get noindex.
  await page.goto("/tools/companies/no-such-company");
  await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
});

test("coding benchmarks show provider marks and rank the tested setups by metric", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.route("**/api/tools?*", async route => {
    const response = await route.fetch();
    const json = await response.json();
    json.items = [{ ...json.items[0], slug: "claude-code", name: "Claude Code", companySlug: null, company: null,
      category: "cli", pricing: "paid", rating: null, saveCount: 0, votes: 0, worksFromIran: "unknown", iranPayment: "unknown", persianSupport: "unknown" }];
    json.meta.total = 1;
    await route.fulfill({ json });
  });
  await page.goto("/en/tools");
  await expect(page.locator('article [data-provider="Anthropic"] svg').first()).toBeVisible();
  await page.getByRole("navigation", { name: "AI directory sections" }).getByRole("link", { name: "Benchmarks" }).click();
  await expect(page).toHaveURL(/\/en\/tools\/benchmarks$/);
  await expect(page.getByRole("heading", { name: "Coding benchmarks" })).toBeVisible();
  const results = page.locator("#models");
  const first = results.getByRole("listitem").first();
  await expect(first).toContainText("GitHub Copilot");
  await expect(first).toContainText("71.2%");
  await page.screenshot({ path: testInfo.outputPath("benchmarks.png") });
  await expect(page.getByRole("link", { name: "Terminal tasks" })).toHaveCSS("box-shadow", "none");
  await expect(results.getByRole("listitem")).toHaveCount(76);
  await expect(results.getByRole("status")).toHaveText("63 models · 76 of 76 setups");
  await page.getByRole("link", { name: "Explore all models" }).click();
  await expect(page).toHaveURL(/#models$/);
  await page.screenshot({ path: testInfo.outputPath("explorer.png") });
  const download = page.waitForEvent("download");
  await results.getByRole("button", { name: "Download CSV" }).click();
  const csv = await readFile(await (await download).path(), "utf8");
  expect(csv.split("\r\n")).toHaveLength(77);
  expect(csv).toContain('"Inkling","Thinking Machines Lab"');
  await results.getByRole("button", { name: "Cost per attempt" }).press("Enter");
  await expect(first).toContainText("Hy4 Flash");
  await expect(first).toContainText("$0.05");
  await results.getByRole("button", { name: "Time per attempt" }).press("Space");
  await expect(first).toContainText("Inkling Small");
  await expect(first).toContainText("7.9 min");
  await first.locator("summary").press("Enter");
  await expect(first.getByText("3 / 330")).toBeVisible();
  const search = results.getByRole("searchbox");
  await search.fill("GPT-6 Astra");
  await expect(results.getByRole("listitem")).toHaveCount(5);
  await results.getByRole("combobox", { name: "Horizontal axis" }).click();
  await page.getByRole("option", { name: /Tokens per attempt/ }).click();
  await results.getByRole("combobox", { name: "Inspect setup" }).click();
  await page.getByRole("option", { name: /Astra · low/ }).click();
  await expect(results.getByRole("img", { name: /Pass@5 63.64%/ })).toBeVisible();
  await results.getByRole("combobox", { name: "Reasoning effort" }).click();
  await page.getByRole("option", { name: "medium" }).click();
  await expect(results.getByRole("listitem")).toHaveCount(1);
  await expect(first).toContainText("medium");
  const filtered = page.waitForEvent("download");
  await results.getByRole("button", { name: "Download CSV" }).click();
  expect((await readFile(await (await filtered).path(), "utf8")).split("\r\n")).toHaveLength(2);
  await search.fill("zzzz");
  await expect(results.getByText("No setups match these filters.")).toBeVisible();
  await results.getByRole("button", { name: "Clear filters" }).click();
  await expect(results.getByRole("listitem")).toHaveCount(76);
  const licensed = results.getByRole("button", { name: /Open-source license/ });
  await licensed.click();
  await expect(licensed).toHaveAttribute("aria-pressed", "true");
  await expect(results.getByRole("listitem")).toHaveCount(7);
  await results.screenshot({ path: testInfo.outputPath("open-source-setups.png") });
  await results.getByRole("button", { name: /All setups/ }).click();
  await expect(results.getByRole("listitem")).toHaveCount(76);
  await page.setViewportSize({ width: 375, height: 880 });
  const labels = results.getByText("100%", { exact: true });
  await expect(labels).toHaveCount(2);
  for (const label of await labels.all()) await expect(label).toHaveCSS("white-space", "nowrap");
  await expect(results.getByText("@5", { exact: true })).toHaveCSS("white-space", "nowrap");
  await results.locator("section").first().screenshot({ path: testInfo.outputPath("scatter.png") });
  await results.locator("section").last().screenshot({ path: testInfo.outputPath("curve.png") });;
  await page.getByRole("link", { name: "Feature work" }).click();
  await expect(page.getByRole("heading", { name: "Feature completion" })).toBeVisible();
  await expect(page.getByText("75.4%")).toBeVisible();
  await expect(page.getByRole("link", { name: "CCBench" })).toHaveAttribute("href", "https://ccbench.org/");
  await page.setViewportSize({ width: 320, height: 800 });
  await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await page.getByRole("link", { name: "Terminal tasks" }).click();
  await expect(results).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});

test("model categories filter the catalog without calling a custom license open source", async ({ page }, testInfo) => {
  const db = new DatabaseSync(new URL(process.env.VHOUSE_TEST_DATABASE!));
  const insert = db.prepare(`INSERT INTO "AiEntry" (id, kind, slug, name, company, category, data, searchText, source, updatedAt)
    VALUES (?, 'model', ?, ?, 'Acme', 'Language', ?, ?, 'category-test', ?)`);
  try {
    for (const [slug, name, data] of [
      ["category-mit", "Permissive Model", { openWeight: true, license: "MIT", runsAtHome: true }],
      ["category-custom", "Custom Terms Model", { openWeight: true, license: "Modified MIT", api: true }],
      ["category-closed", "Hosted Model", { openWeight: false, api: true }],
    ] as const) insert.run(slug, slug, name, JSON.stringify(data), name.toLowerCase(), new Date().toISOString());

    await page.setViewportSize({ width: 1440, height: 960 });
    await page.goto("/en/tools/models");
    const categories = page.getByRole("group", { name: "Model categories" });
    const rows = page.locator("tbody tr");
    await expect(rows).toHaveCount(3);
    await page.screenshot({ path: testInfo.outputPath("model-categories.png") });
    await categories.getByRole("link", { name: /Open-source license/ }).click();
    await expect(page).toHaveURL(/group=open-source/);
    await expect(rows).toHaveCount(1);
    await expect(rows).toContainText("Permissive Model");
    await categories.getByRole("link", { name: /Open weights/ }).press("Enter");
    await expect(rows).toHaveCount(2);
    await categories.getByRole("link", { name: /All models/ }).click();
    await expect(rows).toHaveCount(3);
    await page.setViewportSize({ width: 320, height: 800 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await page.screenshot({ path: testInfo.outputPath("model-categories-320.png") });
  } finally {
    db.exec(`DELETE FROM "AiEntry" WHERE source = 'category-test'`);
    db.close();
  }
});
