import { expect, test } from "@playwright/test";

test.beforeEach(async ({ context, baseURL }) => {
  await context.addCookies([{ name: "vhouse-locale", value: "en", url: baseURL! }]);
});

test("weekly launch heading shares the homepage frame on large screens", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto("/");
  const launches = page.locator("#launches");
  await expect(launches).toBeAttached();
  const frame = await page.locator("main .shell").first().boundingBox();
  const section = await launches.boundingBox();
  expect(frame).not.toBeNull();
  expect(section).not.toBeNull();
  expect(Math.abs(frame!.x - section!.x)).toBeLessThan(2);
  expect(Math.abs(frame!.width - section!.width)).toBeLessThan(2);
  expect(section!.width).toBeLessThanOrEqual(1240);
});

test("active community tab stays inside the mobile navigation strip", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto("/community?tab=help");
  const active = page.getByRole("group", { name: "Filter posts" }).getByRole("button", { name: /^Help requests/ });
  await expect(active).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(/\/en\/community\?tab=help$/);
  await expect.poll(() => active.evaluate(element => {
    const item = element.getBoundingClientRect();
    const strip = element.parentElement!.getBoundingClientRect();
    return item.left >= strip.left - 2 && item.right <= strip.right + 2;
  })).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(322);
});

test("mobile discovery reserves space until the first project arrives", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  await page.route(/\/api\/projects(\?|$)/, async (route) => {
    await pending;
    await route.continue();
  });
  try {
    await page.goto("/", { waitUntil: "domcontentloaded" });
    const placeholder = page.locator("#launches [role=status]").first();
    await expect(placeholder).toBeVisible();
    expect((await placeholder.boundingBox())!.height).toBeGreaterThan(300);
  } finally {
    release();
  }
  const first = page.locator("#launches article").first();
  await expect(first).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
