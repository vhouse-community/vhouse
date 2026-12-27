import { expect, test } from "@playwright/test";
import { seedDirectoryTools } from "./tool-fixture";

test.setTimeout(75_000);

test("Explore remembers a guest’s category, priority, and reel", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const projects = await (await page.request.get("/api/projects")).json();
  const candidates = projects.filter((project: { category: string }) => project.category === "productivity");
  const testRequest = { id: "example-request", title: "Test a note", minutes: 5 };
  await page.route("**/api/projects?locale=en", (route) => route.fulfill({ json: [
    { ...candidates[0], votes: 800, openTest: null },
    { ...candidates[1], votes: 500, openTest: testRequest },
    ...projects.filter((project: { category: string }) => project.category !== "productivity"),
  ] }));

  await page.goto("/en/explore");
  const category = page.getByRole("combobox", { name: "Category" });
  async function selectCategory(name: string) {
    await category.click();
    await page.getByRole("option", { name, exact: true }).click();
  }
  const priority = page.getByRole("checkbox", { name: "Open tests first" });
  const feed = page.getByRole("region", { name: "Explore projects" });
  const first = feed.getByRole("article", { name: candidates[0].name, exact: true });
  const second = feed.getByRole("article", { name: candidates[1].name, exact: true });
  await category.focus();
  await page.keyboard.press("Space");
  await page.getByRole("option", { name: "Productivity", exact: true }).click();
  await expect(category).toContainText("Productivity");
  await expect(first).toBeInViewport();
  await expect(priority).toHaveAccessibleDescription("Open tests in these results: 1");
  await priority.check();
  const request = second.getByRole("link", { name: /Test this project/ });
  await expect(request).toHaveAttribute("href", "/en/community/posts/example-request#test-feedback");
  await expect(request).toContainText("5 min");
  await expect(request).toBeInViewport();
  await page.setViewportSize({ width: 320, height: 600 });
  await expect(request).toBeInViewport({ ratio: 1 });
  await expect(second.getByRole("link", { name: "Details", exact: true })).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 390, height: 844 });
  await feed.focus();
  await page.keyboard.press("ArrowDown");
  await expect(first).toBeInViewport();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("vhouse:explore-preferences") ?? "{}").positions?.["productivity:true"]))
    .toBe(candidates[0].slug);
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(priority).toBeChecked();
  await expect(category).toContainText("Productivity");
  await expect(first).toBeInViewport();
  await selectCategory("AI");
  await expect(priority).toHaveAccessibleDescription("Open tests in these results: 0");
  await expect(feed.getByRole("article").first()).toBeInViewport();
  await expect(first).toHaveCount(0);
  await selectCategory("Productivity");
  await expect(first).toBeInViewport();
});

test("the Iran directory links evidence and keeps imported claims unverified", async ({ page }) => {
  const cleanup = seedDirectoryTools([
    { slug: "iran-test-ollama", name: "Ollama", website: "https://ollama.com" },
    { slug: "iran-test-imported", name: "Iran Test Imported", accessClaim: "yes" },
  ]);
  try {
    await page.setViewportSize({ width: 320, height: 820 });
    await page.goto("/en/tools/iran");
    await expect(page.getByRole("heading", { name: "Works in Iran" })).toBeVisible();
    await expect(page.locator("time[datetime]")).toHaveCount(10);
    await expect(page.getByRole("link", { name: "Provider documentation" }).first()).toHaveAttribute("href", /help\.openai\.com/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.getByRole("link", { name: "Access unknown", exact: true }).click();
    await expect(page).toHaveURL(/\/tools\?iran=unknown$/);
    await expect(page.getByRole("link", { name: "Iran Test Imported", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Ollama", exact: true })).toHaveCount(0);
    await page.getByRole("link", { name: /Ask the tool advisor/ }).click();
    await expect(page).toHaveURL(/\/tools\/advisor$/);
    await page.goto("/en/tools/iran-test-ollama");
    const access = page.getByRole("region", { name: "Access from Iran" });
    const reviewed = await (await page.request.get("/api/tools/iran-test-ollama")).json();
    expect(["offline", "stale"]).toContain(reviewed.iranAccess.status);
    await expect(access.getByText(reviewed.iranAccess.status === "offline" ? "Runs offline after setup" : "Review out of date")).toBeVisible();
    await expect(access.getByRole("link", { name: "Provider documentation" })).toHaveAttribute("href", "https://docs.ollama.com/faq");
  } finally { cleanup(); }
});
