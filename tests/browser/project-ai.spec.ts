import { expect, test } from "@playwright/test";

test("makers publish, change and clear a project AI setup", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: "vhouse-locale", value: "en", url: baseURL! }]);
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const login = await page.request.post("/api/auth/login", {
    data: { email: "maker@shipir.local", password: "ShipIR-demo-2026" },
  });
  expect(login.ok()).toBeTruthy();
  await page.route("**/catalog/ai-tools", (route) => route.fulfill({ json: {
    models: [
      { id: "openai/gpt-5", name: "GPT-5", provider: "OpenAI" },
      { id: "anthropic/claude", name: "Claude Sonnet", provider: "Anthropic" },
    ],
    harnesses: [{ id: "harness/cli", name: "Example CLI" }],
    live: false, fetchedAt: null,
  } }));
  await page.goto("/submit");
  await page.getByLabel("Project name").fill("Setup example");
  await page.getByLabel("Short description").fill("A setup for testing");
  await page.getByLabel("About the project").fill("Example product with an agent skill.");
  const main = page.getByRole("combobox", { name: "Most-used model" });
  await main.fill("ChatGPT");
  await expect(page.getByRole("option", { name: /GPT-5/ }).locator("svg")).toBeVisible();
  await main.press("Enter");
  const other = page.getByRole("combobox", { name: "Other models and agent harnesses" });
  await other.fill("Example CLI");
  await other.press("Enter");
  await other.press("Escape");
  await page.getByRole("button", { name: "Add skill" }).click();
  await page.getByLabel("Skill name").fill("UI review");
  await page.getByLabel("How did you use this skill?").fill("بررسی دسترس‌پذیری");
  await page.getByRole("button", { name: "Publish project" }).click();
  const setup = page.getByRole("region", { name: "AI setup" });
  await expect(setup).toContainText("GPT-5");
  await page.reload();
  await expect(setup).toContainText("Example CLI");
  await expect(setup).toContainText("بررسی دسترس‌پذیری");
  const edit = page.locator('a[href^="/submit?edit="]').first();
  await edit.click();
  await expect(page.getByLabel("Skill name")).toHaveValue("UI review");
  await main.fill("Anthropic");
  await page.getByRole("option", { name: /Claude Sonnet/ }).click();
  const save = page.getByRole("button", { name: "Save changes" });
  await save.click();
  await expect(setup).toContainText("Claude Sonnet");
  await expect(setup).not.toContainText("GPT-5");
  await expect(setup).toContainText("بررسی دسترس‌پذیری");
  await edit.click();
  await page.getByRole("button", { name: "Clear model" }).click();
  await page.getByRole("button", { name: "Remove Example CLI" }).click();
  await page.getByRole("button", { name: "Remove skill" }).click();
  await save.click();
  await expect(page).toHaveURL(/\/projects\//);
  await page.reload();
  await expect(edit).toBeVisible();
  await expect(setup).toHaveCount(0);
});
