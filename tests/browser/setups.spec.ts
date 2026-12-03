import { expect, test } from "@playwright/test";

test("publish a reusable setup and vote on it from the ranked feed", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/community");
  await page.getByRole("link", { name: "Setups", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Setups", exact: true })).toBeVisible();
  await page.locator("header").getByRole("link", { name: "Share a setup" }).click();
  await expect(page.getByRole("link", { name: "Sign in to share" })).toHaveAttribute("href", "/login?next=%2Fsetups%2Fnew");

  const account = {
    name: "Setup Browser Maker", handle: "setup-browser-maker",
    email: "setup-browser-maker@example.test", password: "Example-password-2026",
  };
  expect((await page.request.post("/api/auth/register", { data: account })).status()).toBe(201);
  await page.reload();
  await page.getByLabel("Category").selectOption("research");
  await expect(page.getByText("How do you find sources", { exact: false })).toBeVisible();
  await page.getByLabel("Title").fill("Research a new project");
  await page.getByLabel("Summary").fill("Find existing tools and identify which problem to test first.");
  await page.getByLabel("Workflow").fill("Find three existing tools. Compare their intended audiences, then interview one user.");
  await page.getByLabel("Skills or tools").fill("Interview script");
  await page.getByLabel("Reusable prompt").fill("List three existing tools and cite each source.");
  await page.getByRole("button", { name: "Publish setup" }).click();
  await expect(page).toHaveURL(/\/setups\/c[a-z0-9]+$/);
  await expect(page.getByRole("heading", { level: 1, name: "Research a new project" })).toBeVisible();
  await expect(page.getByText("List three existing tools and cite each source.")).toBeVisible();
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByRole("button", { name: "Copy prompt" }).click();
  await expect(page.getByRole("status")).toHaveText("Prompt copied.");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("List three existing tools and cite each source.");
  await page.getByRole("link", { name: "All setups" }).click();
  await page.getByRole("button", { name: "Research", exact: true }).click();

  const row = page.getByRole("listitem").filter({ hasText: "Research a new project" });
  const vote = row.getByRole("button", { name: /Vote for Research a new project/ });
  await expect(vote).toHaveAttribute("aria-pressed", "false");
  await vote.click();
  await expect(vote).toHaveAttribute("aria-pressed", "true");
  await expect(row.getByText("Top #1")).toBeVisible();
  const sparkle = row.getByText("Top #1").locator("svg");
  await expect(sparkle).toHaveCSS("animation-name", "none");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

  await page.reload();
  await expect(vote).toHaveAttribute("aria-pressed", "true");
  await vote.click();
  await expect(vote).toHaveAttribute("aria-pressed", "false");
  await expect(row.getByText("Top #1")).toHaveCount(0);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByLabel("Sort by").selectOption("latest");
  await expect(row).toBeVisible();
});
