import { expect, test } from "@playwright/test";

for (const width of [320, 390, 768]) {
  test(`phone menu opens the same sections beside the bottom navigation at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/en/projects");
    const dock = page.getByRole("navigation", { name: "Bottom navigation" });
    await expect(dock).toBeInViewport();
    const trigger = page.getByRole("button", { name: "Open menu" });
    await expect(trigger).toBeInViewport({ ratio: 1 });
    await trigger.click();
    const menu = page.getByRole("dialog", { name: "Main menu" });
    await expect(menu.getByRole("list", { name: "Main sections" }).getByRole("link")).toHaveText(["Home", "Projects", "Explore", "Community", "AI tools", "Deployments"]);
    await expect(menu.getByRole("link", { name: "Projects", exact: true })).toHaveAttribute("aria-current", "page");
    await expect(menu.getByRole("button", { name: "All sections" })).toBeInViewport({ ratio: 1 });
    await expect(menu.getByRole("button", { name: "Appearance" })).toBeInViewport({ ratio: 1 });
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await expect(trigger).toBeFocused();

    await trigger.click();
    await menu.getByRole("link", { name: "Builders", exact: true }).click();
    await expect(page).toHaveURL(/\/en\/builders$/);
    await expect(menu).toHaveCount(0);
    await expect(dock).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}

test("phone menu closes from the backdrop, the current page and a tab change", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/en/community");
  const trigger = page.getByRole("button", { name: "Open menu" });
  const menu = page.getByRole("dialog", { name: "Main menu" });
  await trigger.click();
  await menu.getByRole("button", { name: "Close menu" }).click();
  await expect(menu).toHaveCount(0);
  await trigger.click();
  await expect(menu).toBeVisible();
  await page.mouse.click(380, 400);
  await expect(menu).toHaveCount(0);
  await trigger.click();
  await menu.getByRole("link", { name: "Community", exact: true }).click();
  await expect(menu).toHaveCount(0);
  await trigger.click();
  await menu.getByRole("link", { name: "Help requests" }).click();
  await expect(page).toHaveURL(/tab=help$/);
  await expect(menu).toHaveCount(0);
});

test("phone menu hands over to search and to the section directory", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/en/projects");
  const trigger = page.getByRole("button", { name: "Open menu" });
  const menu = page.getByRole("dialog", { name: "Main menu" });
  await trigger.click();
  await menu.getByRole("button", { name: "Search", exact: true }).click();
  await expect(menu).toHaveCount(0);
  await expect(page.locator(".command-dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".command-dialog")).toHaveCount(0);
  await trigger.click();
  await menu.getByRole("button", { name: "All sections" }).click();
  await page.getByRole("dialog", { name: "All of V-House" }).getByRole("link", { name: "Podcast" }).click();
  await expect(page).toHaveURL(/\/en\/podcast$/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("the menu is reachable from Explore and from detail pages, and opens on the right in Persian", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  const menu = page.getByRole("dialog");
  for (const path of ["/explore", "/projects/hamnevesht"]) {
    await page.goto(path);
    await page.getByRole("button", { name: "بازکردن منو" }).click();
    await expect(menu.getByRole("link", { name: "انجمن", exact: true })).toBeVisible();
    await expect.poll(async () => { const box = (await menu.boundingBox())!; return Math.round(box.x + box.width); }).toBe(390);
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
  }
});

for (const path of ["/", "/en"]) {
  test(`the logo sits beside the phone menu button on ${path}`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto(path);
    const button = (await page.locator(".menu-trigger").boundingBox())!;
    const logo = (await page.locator(".site-header .brand").boundingBox())!;
    const gap = Math.max(logo.x - (button.x + button.width), button.x - (logo.x + logo.width));
    expect(gap).toBeLessThan(16);
  });
}
