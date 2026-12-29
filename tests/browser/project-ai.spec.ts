import { resolve } from "node:path";
import { expect, test } from "@playwright/test";

test("makers publish, change and clear a project AI setup", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: "vhouse-locale", value: "en", url: baseURL! }]);
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const login = await page.request.post("/api/auth/login", {
    data: { email: "maker@vhouse.local", password: "VHouse-demo-2026" },
  });
  expect(login.ok()).toBeTruthy();
  await page.route("**/catalog/ai-tools", (route) => route.fulfill({ json: {
    models: [
      { id: "openai/gpt-5", name: "GPT-5", provider: "OpenAI" },
      ...Array.from({ length: 10 }, (_, i) => ({ id: `mistral/model-${i}`, name: `Model ${i}` })),
      { id: "meta/example", name: "Meta example" },
      { id: "moonshotai/example", name: "Moon example" },
      { id: "zhipuai/example", name: "Z example" },
      { id: "anthropic/claude", name: "Claude Sonnet", provider: "Anthropic" },
    ],
    harnesses: [{ id: "harness/cli", name: "Example CLI" }],
    live: false, fetchedAt: null,
  } }));
  await page.goto("/submit");
  await page.getByLabel("Project name").fill("Setup example");
  await page.getByLabel("Short description").fill("A setup for testing");
  await page.getByLabel("About the project").fill("Example product with an agent skill.");
  await page.locator("summary", { hasText: "More details" }).click();
  const main = page.getByRole("combobox", { name: "Most-used model" });
  for (const [alias, name] of [["Kimi", "Moon example"], ["GLM", "Z example"], ["Llama", "Meta example"]]) {
    await main.fill(alias);
    await expect(page.getByRole("option", { name }).locator("svg")).toHaveAttribute("fill", "currentColor");
  }
  await main.fill("Mistral");
  const last = page.getByRole("option", { name: "Model 9", exact: true });
  await expect(last.locator("svg")).toHaveAttribute("fill", "currentColor");
  for (let i = 0; i < 9; i++) await main.press("ArrowDown");
  await expect(last).toHaveAttribute("aria-selected", "true");
  await expect(last).toBeInViewport();
  await main.press("Enter");
  await expect(page.getByRole("button", { name: "Clear model" })).toBeVisible();
  await main.fill("ChatGPT");
  await expect(page.getByRole("option", { name: /GPT-5/ }).locator("svg")).toBeVisible();
  await main.press("Enter");
  const other = page.getByRole("combobox", { name: "Other models and agent harnesses" });
  await other.fill("Example CLI");
  await other.press("Enter");
  await other.press("Backspace");
  await expect(page.getByRole("button", { name: "Remove Example CLI" })).toBeVisible();
  await other.press("Escape");
  await page.getByRole("button", { name: "Add skill" }).click();
  await page.getByLabel("Skill name").fill("UI review");
  await page.getByLabel("How did you use this skill?").fill("بررسی دسترس‌پذیری");
  const publish = page.getByRole("button", { name: "Publish project" });
  await expect(publish).toBeDisabled();
  const required = page.getByText("At least one image is required to publish or update a project.");
  await expect(required).toBeVisible();
  const upload = () => page.getByLabel("Add images").setInputFiles(resolve("apps/web/public/sections/projects-v2.webp"));
  await upload();
  await expect(publish).toBeEnabled();
  await expect(required).toBeHidden();
  await page.route("**/api/projects", async (route) => {
    await expect(main).toBeDisabled();
    await expect(other).toBeDisabled();
    await expect(page.getByRole("button", { name: "Clear model" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Remove Example CLI" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Add skill" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Remove skill" })).toBeDisabled();
    await expect(page.getByLabel("Skill name")).toBeDisabled();
    await expect(page.getByLabel("How did you use this skill?")).toBeDisabled();
    await route.continue();
  }, { times: 1 });
  await publish.click();
  const setup = page.getByRole("region", { name: "AI setup" });
  await expect(setup).toContainText("GPT-5");
  await page.reload();
  await expect(setup).toContainText("Example CLI");
  await expect(setup).toContainText("بررسی دسترس‌پذیری");
  const edit = page.locator('a[href^="/en/submit?edit="]').first();
  await edit.click();
  await expect(page.getByLabel("Skill name")).toHaveValue("UI review");
  await main.fill("Anthropic");
  await page.getByRole("option", { name: /Claude Sonnet/ }).click();
  const save = page.getByRole("button", { name: "Save changes" });
  await expect(save).toBeEnabled();
  await page.getByRole("button", { name: "Remove image 1" }).click();
  await expect(save).toBeDisabled();
  await expect(required).toBeVisible();
  await upload();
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
