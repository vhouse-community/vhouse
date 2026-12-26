import { expect, test } from "@playwright/test";

test("dark is the default and explicit theme choices persist across reloads", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/en/projects");
  const root = page.locator("html");
  const trigger = page.getByRole("button", { name: "Appearance", exact: true });
  await expect(root).toHaveAttribute("data-theme", "dark");
  await expect(trigger).toHaveAttribute("aria-pressed", "false");
  await trigger.click();
  await expect(root).toHaveAttribute("data-theme", "light");
  await expect(trigger).toBeFocused();
  await page.emulateMedia({ colorScheme: "dark" });
  await page.reload();
  await expect(root).toHaveAttribute("data-theme", "light");
  await expect(trigger).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => localStorage.getItem("vhouse:theme"))).toBe("light");
  await trigger.click();
  await expect(root).toHaveAttribute("data-theme", "dark");
  expect(await page.evaluate(() => localStorage.getItem("vhouse:theme"))).toBe("dark");
});

test("theme falls back to dark without system detection and works without storage", async ({ page }) => {
  await page.addInitScript(() => {
    const matchMedia = window.matchMedia.bind(window);
    window.matchMedia = query => {
      if (query.includes("prefers-color-scheme")) throw new Error("Color preference unavailable");
      return matchMedia(query);
    };
    Object.defineProperty(window, "localStorage", { get() { throw new Error("Storage disabled"); } });
  });
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/en/projects");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: "Appearance", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  expect(errors).toEqual([]);
});

test("light theme controls fit mobile and synchronize between tabs", async ({ page, context }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/en/projects");
  const menu = page.getByRole("button", { name: "Open menu" });
  await menu.click();
  const toggle = page.getByRole("dialog").getByRole("button", { name: "Appearance" });
  await expect(toggle).toBeInViewport({ ratio: 1 });
  await toggle.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  const other = await context.newPage();
  await other.goto("/en/projects");
  const otherToggle = other.getByRole("button", { name: "Appearance", exact: true });
  await expect(otherToggle).toHaveAttribute("aria-pressed", "true");
  await otherToggle.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await other.close();
});

test("light project cards preserve voted feedback", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: "vhouse-locale", value: "en", url: baseURL! }]);
  await page.addInitScript(() => localStorage.setItem("vhouse:theme", "light"));
  await page.route(/\/api\/projects(\?|$)/, async route => {
    const response = await route.fetch();
    const projects = await response.json();
    await route.fulfill({ json: projects.map((project: Record<string, unknown>) => ({ ...project, voted: project.slug === "hamnevesht" })) });
  });
  await page.goto("/en/projects");
  const selected = page.getByRole("button", { name: /^Vote for /, pressed: true });
  await expect(selected).toHaveCount(1);
  await page.mouse.move(0, 0);
  await expect(selected.locator("svg")).toBeVisible();
  await expect(selected).toHaveCSS("background-color", "rgb(213, 250, 98)");
  await expect(selected).toHaveCSS("color", "rgb(23, 32, 4)");
  await expect(selected).toHaveCSS("border-top-color", "rgb(115, 147, 33)");
});
