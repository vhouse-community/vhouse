import { expect, test } from "@playwright/test";

test("theme follows the system, persists an override and returns to automatic", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/projects");
  const root = page.locator("html");
  await expect(root).toHaveAttribute("data-theme", "light");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(root).toHaveAttribute("data-theme", "dark");
  const trigger = page.getByRole("button", { name: "Color theme", exact: true });
  await trigger.click();
  await expect(page.getByRole("menuitemradio", { name: "System", exact: true })).toHaveAttribute("aria-checked", "true");
  await page.getByRole("menuitemradio", { name: "Light", exact: true }).click();
  await expect(root).toHaveAttribute("data-theme", "light");
  await expect(trigger).toBeFocused();
  await page.reload();
  await expect(root).toHaveAttribute("data-theme", "light");
  await expect.poll(() => page.evaluate(() => localStorage.getItem("vhouse:theme"))).toBe("light");
  await trigger.click();
  await page.getByRole("menuitemradio", { name: "System", exact: true }).click();
  await expect(root).toHaveAttribute("data-theme", "dark");
  await expect.poll(() => page.evaluate(() => localStorage.getItem("vhouse:theme"))).toBeNull();
  await page.emulateMedia({ colorScheme: "light" });
  await expect(root).toHaveAttribute("data-theme", "light");
  await trigger.click();
  await page.getByRole("menuitemradio", { name: "Dark", exact: true }).click();
  await expect(root).toHaveAttribute("data-theme", "dark");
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
  await page.goto("/projects");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("button", { name: "Color theme", exact: true }).click();
  await page.getByRole("menuitemradio", { name: "Light", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  expect(errors).toEqual([]);
});

test("light theme controls fit mobile and synchronize between tabs", async ({ page, context }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/projects");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByRole("button", { name: "Color theme", exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Color theme", exact: true })).toBeFocused();
  const other = await context.newPage();
  await other.goto("/projects");
  await other.getByRole("button", { name: "Color theme", exact: true }).click();
  await other.getByRole("menuitemradio", { name: "Dark", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await other.close();
});

test("light project cards preserve voted feedback", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: "vhouse-locale", value: "en", url: baseURL! }]);
  await page.addInitScript(() => localStorage.setItem("vhouse:theme", "light"));
  await page.route("**/api/projects", async route => {
    const response = await route.fetch();
    const projects = await response.json();
    await route.fulfill({ json: projects.map((project: Record<string, unknown>, index: number) => ({ ...project, voted: index === 0 })) });
  });
  await page.goto("/projects");
  const selected = page.getByRole("button", { name: /^Vote for /, pressed: true });
  await expect(selected).toHaveCount(1);
  await page.mouse.move(0, 0);
  await expect(selected.locator(".lucide-check")).toBeVisible();
  await expect(selected).toHaveCSS("background-color", "rgb(213, 250, 98)");
  await expect(selected).toHaveCSS("color", "rgb(23, 32, 4)");
  await expect(selected).toHaveCSS("border-top-color", "rgb(115, 147, 33)");
});
