import { expect, test } from "@playwright/test";

test("advisor explains a tailored plan, compares alternatives and updates rankings", async ({ page }) => {
  await page.goto("/en/tools/advisor");
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await expect(page.getByRole("heading", { level: 1, name: "Tell us your work in one sentence. Get the right tools." })).toBeVisible();

  await page.getByRole("button", { name: "Show my tool plan" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Describe your work or pick at least one task.");
  const description = page.getByRole("textbox", { name: "What do you do, and what takes too much time?" });
  await expect(description).toBeFocused();

  await description.fill("I run an online clothing shop and need an online store.");
  await page.getByRole("button", { name: "Website and online store" }).click();
  await page.getByRole("button", { name: "Show my tool plan" }).click();

  const results = page.locator("section[aria-labelledby='advisor-results-title']");
  await expect(results.getByRole("heading", { name: "What we understood" })).toBeVisible();
  await expect(results.getByText("Shop or online store", { exact: true })).toBeVisible();
  await expect(results.getByText("Website and online store", { exact: true }).first()).toBeVisible();

  const group = page.locator("section[aria-labelledby='advisor-need-site']");
  const primaryCard = group.getByRole("article").first();
  await expect(primaryCard.getByRole("heading", { level: 4 }).first()).toHaveText("WordPress + WooCommerce");
  await expect(primaryCard.getByText("Best overall", { exact: true })).toBeVisible();
  await expect(primaryCard.getByText("Conditions and access", { exact: true })).toBeVisible();
  await expect(group.getByRole("heading", { name: "Alternatives" })).toBeVisible();
  await expect(group.getByRole("link", { name: /^Visit .* website/ }).first()).toBeVisible();

  const comparison = page.locator("section[aria-labelledby='advisor-compare-title']");
  await expect(comparison.getByRole("table")).toBeVisible();
  await expect(comparison.getByRole("row", { name: /WordPress \+ WooCommerce/ })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Your first steps" })).toBeVisible();
  await expect(page.getByRole("heading", { name: /Try WordPress \+ WooCommerce for Website and online store/ })).toBeVisible();

  // Changing budget, Iran access and team size re-ranks the same need.
  await page.getByRole("button", { name: "Best quality" }).click();
  await page.getByRole("button", { name: "Doesn't matter" }).click();
  await page.getByRole("combobox", { name: "Team size" }).click();
  await page.getByRole("option", { name: "Organization", exact: true }).click();
  await expect(primaryCard.getByRole("heading", { level: 4 }).first()).toHaveText("Shopify");
  await expect(results.getByText("Organization", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Start over" }).click();
  await expect(results).toHaveCount(0);
  await expect(description).toBeFocused();
});

test("advisor works with Persian RTL mobile layout and light theme", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.addInitScript(() => {
    try { localStorage.setItem("vhouse:theme", "light"); } catch { /* Storage may be disabled. */ }
  });
  await page.goto("/tools/advisor");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  const noOverflow = () => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
  expect(await noOverflow()).toBeTruthy();

  const results = page.locator("section[aria-labelledby='advisor-results-title']");
  // The example does nothing until the page has hydrated.
  await expect(async () => {
    await page.getByRole("button", { name: "صاحب کافه" }).click();
    await expect(results.getByRole("heading", { name: "آنچه فهمیدیم" })).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expect(results.getByText("کافه یا رستوران", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "اولین قدم‌های شما" })).toBeVisible();
  await expect(page.getByRole("button", { name: "شروع دوباره" })).toBeVisible();
  expect(await noOverflow()).toBeTruthy();

  await page.setViewportSize({ width: 390, height: 844 });
  expect(await noOverflow()).toBeTruthy();
});

test("advisor inserts spoken text and returns from voice mode", async ({ page }) => {
  await page.addInitScript(() => {
    class FakeRecognition {
      lang = "";
      continuous = false;
      interimResults = false;
      maxAlternatives = 1;
      onresult: ((event: unknown) => void) | null = null;
      onerror: ((event: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        setTimeout(() => {
          this.onresult?.({
            results: [{ isFinal: true, 0: { transcript: "I run a small cafe and need an online menu" } }],
          });
        }, 20);
      }
      stop() {
        setTimeout(() => this.onend?.(), 20);
      }
      abort() {}
    }
    (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition = FakeRecognition;
  });
  await page.goto("/en/tools/advisor");
  const voice = page.getByRole("button", { name: "Describe with voice" });
  await expect(voice).toBeVisible();
  await voice.click();
  await expect(page.getByRole("button", { name: "Stop voice input" })).toHaveAttribute("aria-pressed", "true");
  const description = page.getByRole("textbox", { name: "What do you do, and what takes too much time?" });
  await expect(description).toHaveValue("I run a small cafe and need an online menu");
  await page.getByRole("button", { name: "Stop voice input" }).click();
  await expect(page.getByRole("button", { name: "Describe with voice" })).toBeVisible();
  await page.getByRole("button", { name: "Show my tool plan" }).click();
  await expect(page.locator("section[aria-labelledby='advisor-results-title']")).toBeVisible();
  await expect(page.getByText("Café or restaurant", { exact: true })).toBeVisible();
});

test("tools page promotes the advisor and navigation lists it", async ({ page }) => {
  await page.goto("/en/tools");
  await page.getByRole("link", { name: "Not sure? Ask the tool advisor" }).click();
  await expect(page).toHaveURL(/\/en\/tools\/advisor$/);

  const navigation = page.getByRole("navigation", { name: "Main navigation", exact: true });
  const link = navigation.getByRole("link", { name: "AI tool advisor", exact: true });
  await expect(link).toHaveAttribute("aria-current", "page");
  await link.click();
  await expect(page).toHaveURL(/\/en\/tools\/advisor$/);
});
