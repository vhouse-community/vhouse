import { register } from "./mailbox";
import { expect, test } from "@playwright/test";

test("publish a reusable setup and vote on it from the ranked feed", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/en/community");
  await page.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("button", { name: "All sections" }).click();
  await page.getByRole("link", { name: "Setups", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Setups", exact: true })).toBeVisible();
  await page.locator("header").getByRole("link", { name: "Share a setup" }).click();
  await expect(page.getByRole("link", { name: "Sign in to share" })).toHaveAttribute("href", "/en/login?next=%2Fsetups%2Fnew");

  const handle = "setup-" + Date.now();
  const account = {
    name: "Setup Browser Maker", handle,
    email: `${handle}@example.test`, password: "Example-password-2026",
  };
  await register(page.request, account);
  await page.reload();
  await page.getByLabel("Category").click();
  await page.getByRole("option", { name: "Research", exact: true }).click();
  await expect(page.getByText("How do you find sources", { exact: false })).toBeVisible();
  await page.getByLabel("Title").fill("Research a new project");
  await page.getByLabel("Summary").fill("Find existing tools and identify which problem to test first.");
  await page.getByLabel("Result", { exact: true }).fill("A shortlist of research questions and candidate tools.");
  await page.getByLabel("Demo, video, or project link").fill("https://example.com/research");
  await page.getByLabel("GitHub repository").fill("https://github.com/example/research");
  await page.getByRole("button", { name: "Add a resource link" }).click();
  await expect(page.getByLabel("Link 1 URL")).toBeFocused();
  await page.keyboard.type("https://example.com/notes");
  await page.getByLabel("Link 1 label").fill("Research notes");
  await page.getByRole("button", { name: "Add a resource link" }).click();
  await page.getByRole("button", { name: "Remove link 2" }).click();
  await expect(page.getByLabel("Link 2 URL")).toHaveCount(0);
  await page.getByLabel("Workflow").fill("Find three existing tools. Compare their intended audiences, then interview one user.");
  await page.getByLabel("Skills or tools").fill("Interview script");
  await page.getByLabel("Reusable prompt").fill("List three existing tools and cite each source.");
  await page.route("**/api/setups", (route) => route.fulfill({ status: 503 }), { times: 1 });
  await page.getByRole("button", { name: "Publish setup" }).click();
  await expect(page.locator("form").getByRole("alert")).toHaveText("Could not publish your setup. Try again.");
  await expect(page.getByLabel("Link 1 URL")).toHaveValue("https://example.com/notes");
  await expect(page.getByLabel("Result", { exact: true })).toHaveValue("A shortlist of research questions and candidate tools.");
  await page.getByRole("button", { name: "Publish setup" }).click();
  await expect(page).toHaveURL(/\/setups\/c[a-z0-9]+$/);
  await expect(page.getByRole("heading", { level: 1, name: "Research a new project" })).toBeVisible();
  await expect(page.getByText("List three existing tools and cite each source.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "What was built" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "How to use it" })).toBeVisible();
  await expect(page.getByRole("link", { name: "View what was built" })).toHaveAttribute("href", "https://example.com/research");
  await expect(page.getByRole("link", { name: "GitHub repository" })).toHaveAttribute("href", "https://github.com/example/research");
  await expect(page.getByRole("link", { name: "Research notes" })).toHaveAttribute("href", "https://example.com/notes");
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByRole("button", { name: "Copy prompt" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Prompt copied." })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("List three existing tools and cite each source.");
  await page.getByRole("button", { name: "Copy setup link" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Setup link copied." })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(page.url());
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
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
  await page.getByLabel("Sort by").click();
  await page.getByRole("option", { name: "Newest" }).click();
  await expect(row).toBeVisible();
});

test("curated examples show source links and repository screenshots", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/en/setups");
  await page.getByRole("link", { name: "Browse examples" }).click();
  await expect(page).toHaveURL(/#setup-examples-title$/);
  const design = page.getByRole("link", { name: "Compare design directions on a mockup canvas" });
  await design.focus();
  await expect(design).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "What was built" })).toBeVisible();
  for (const caption of ["Comparison canvas", "Weather widget", "CPU fan control"]) {
    const preview = page.getByRole("img", { name: caption, exact: true });
    await preview.scrollIntoViewIfNeeded();
    await expect.poll(() => preview.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  }
  await expect(page.getByRole("link", { name: "How to use it" })).toHaveAttribute("href", "#setup-workflow");
  await expect(page.getByRole("link", { name: "Skill instructions" })).toHaveAttribute("href", /github\.com.*SKILL\.md$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  await page.getByRole("link", { name: "All setups" }).click();
  await page.getByRole("link", { name: "Build a launch video with HyperFrames" }).click();
  await expect(page.getByRole("link", { name: "View what was built" })).toHaveAttribute("href", /website-to-launch-v1\.mp4$/);
  await expect(page.getByRole("link", { name: "Video skill on GitHub" })).toHaveAttribute("href", /heygen-com\/hyperframes.*SKILL\.md$/);
});
