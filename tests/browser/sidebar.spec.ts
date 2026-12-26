import { expect, test, type Page } from "@playwright/test";

const navigation = (page: Page) => page.getByRole("navigation", { name: "Main navigation", exact: true });

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
});

test("sidebar leads with the main routes and marks the most specific section", async ({ page }) => {
  await page.goto("/en");
  const nav = navigation(page);
  await expect(nav.getByRole("list", { name: "Main sections" }).getByRole("link")).toHaveText(["Home", "Projects", "Explore", "Community", "AI tools", "Deployments"]);
  await expect(nav.getByRole("link", { name: "Home", exact: true })).toHaveAttribute("aria-current", "page");
  await nav.getByRole("link", { name: "This week's launches" }).click();
  await expect(page).toHaveURL(/\/en\/launches\/weekly$/);
  await nav.getByRole("link", { name: "Models", exact: true }).click();
  await expect(page).toHaveURL(/\/en\/tools\/models$/);
  await expect(nav.locator("[aria-current]")).toHaveText("Models");

  await page.goto("/en/community?tab=help");
  await expect(nav.locator("[aria-current]")).toHaveText("Help requests");
  await nav.getByRole("link", { name: "Community", exact: true }).click();
  await expect(nav.locator("[aria-current]")).toHaveText("Community");
  await page.goto("/en/projects/hamnevesht");
  await expect(nav.locator("[aria-current=location]")).toHaveText("Projects");
});

test("every sidebar link fits a 1440 by 900 window, and the rest open from All sections", async ({ page }) => {
  await page.goto("/en");
  const nav = navigation(page);
  const all = page.getByRole("banner").getByRole("button", { name: "All sections", exact: true });
  await expect(all).toBeInViewport({ ratio: 1 });
  expect(await nav.evaluate(element => element.scrollHeight <= element.clientHeight)).toBe(true);
  await all.click();
  const dialog = page.getByRole("dialog", { name: "All of V-House" });
  await dialog.getByRole("link", { name: "Podcast" }).click();
  await expect(page).toHaveURL(/\/en\/podcast$/);
  await expect(all).toHaveAttribute("data-selected", "");
});

test("the chosen row lights up before its page arrives", async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route(url => url.pathname === "/en/builders", async route => { await held; await route.continue(); });
  await page.goto("/en");
  const nav = navigation(page);
  await nav.getByRole("link", { name: "Builders" }).click();
  try {
    await expect(nav.locator("[data-pending]")).toHaveText("Builders");
  } finally {
    release();
  }
  await expect(page).toHaveURL(/\/en\/builders$/);
  await expect(nav.locator("[data-pending]")).toHaveCount(0);
});

test("a section far down the list is scrolled into view on arrival", async ({ page }) => {
  await page.route("**/api/auth/me", route => route.fulfill({ json: { name: "Mina", handle: "mina" } }));
  await page.setViewportSize({ width: 1280, height: 640 });
  await page.goto("/en/dashboard/blogs");
  await expect(navigation(page).getByRole("link", { name: "My blogs", exact: true })).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test("groups and the collapsed state are remembered and keep keyboard focus", async ({ page }) => {
  await page.goto("/en");
  const nav = navigation(page);
  const group = nav.getByRole("button", { name: "AI directory", exact: true });
  await group.focus();
  await page.keyboard.press("Enter");
  await expect(group).toHaveAttribute("aria-expanded", "false");
  await expect(nav.getByRole("link", { name: "Ranking" })).toBeHidden();
  await page.reload();
  await expect(group).toHaveAttribute("aria-expanded", "false");

  await page.getByRole("button", { name: "Collapse sidebar" }).click();
  const expand = page.getByRole("button", { name: "Expand sidebar" });
  await expect(expand).toBeFocused();
  const pageStart = () => page.getByRole("main").evaluate(element => element.getBoundingClientRect().left);
  expect(await pageStart()).toBe(88);
  await page.reload();
  expect(await pageStart()).toBe(88);
  await expect(nav.getByRole("button", { name: "More navigation" })).toBeVisible();
  await expand.click();
  await expect(page.getByRole("button", { name: "Collapse sidebar" })).toBeFocused();
  expect(await pageStart()).toBe(256);
});

test("search opens from the sidebar and by shortcut, then returns focus", async ({ page }) => {
  await page.goto("/en");
  const search = page.getByRole("banner").getByRole("button", { name: "Search", exact: true });
  await search.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(search).toBeFocused();
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("dialog")).toBeVisible();
});

test("workspace links appear only after signing in", async ({ page }) => {
  let session: object | null = null;
  await page.route("**/api/auth/me", route => route.fulfill({ json: session }));
  const loaded = page.waitForResponse("**/api/auth/me");
  await page.goto("/en");
  await loaded;
  const nav = navigation(page);
  await expect(page.getByRole("banner").getByRole("link", { name: "Sign in", exact: true })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Messages" })).toHaveCount(0);
  session = { name: "Mina", handle: "mina" };
  await page.evaluate(() => window.dispatchEvent(new Event("vhouse:session")));
  await expect(nav.getByRole("link", { name: "Messages" })).toBeVisible();
  await expect(page.getByRole("banner").getByRole("link", { name: "Profile", exact: true })).toContainText("@mina");
});

test("Persian sidebar sits on the right and the reading buddy stays off it", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("vhouse:reading-buddy", JSON.stringify({ x: 5000, y: 5000, mini: true })));
  await page.goto("/");
  const sidebar = (await page.getByRole("banner").boundingBox())!;
  expect(sidebar.x + sidebar.width).toBe(1440);
  const buddy = page.locator("[aria-controls=reading-buddy-menu]");
  const box = (await buddy.boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(sidebar.x);
});
