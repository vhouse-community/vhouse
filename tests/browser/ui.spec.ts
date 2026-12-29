import { expect, test } from "@playwright/test";

test("mobile profile tab and launch jump support keyboard navigation", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/en");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to main content" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();

  const tabs = page.getByRole("navigation", { name: "Bottom navigation" });
  await expect(tabs).toBeInViewport();
  await expect(tabs.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
  await page.getByRole("link", { name: "Discover projects" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("region", { name: "Discover projects" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "All projects" })).toBeFocused();
  await tabs.getByRole("link", { name: "Projects" }).click();
  await expect(page).toHaveURL(/\/projects$/);
  await expect(tabs.getByRole("link", { name: "Projects" })).toHaveAttribute("aria-current", "page");
  await tabs.getByRole("button", { name: "More navigation" }).click();
  const profile = page.getByRole("dialog").getByRole("link", { name: "Profile", exact: true });
  await profile.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/profile$/);
  await expect(tabs.getByRole("button", { name: "More navigation" })).toHaveAttribute("data-selected", "");
  const signIn = page.getByRole("main").getByRole("link", { name: "Sign in", exact: true });
  await expect(signIn).toBeVisible();
  await signIn.click();
  await expect(page).toHaveURL(/\/login\?next=%2Fprofile$/);
  await expect(tabs).toHaveCount(0);
  await page.getByRole("button", { name: "Back" }).click();
  await expect(page).toHaveURL(/\/profile$/);
  await expect(tabs.getByRole("button", { name: "More navigation" })).toHaveAttribute("data-selected", "");
});

test("mobile navigation moves the indicator while the destination is loading", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let resumeNavigation!: () => void;
  const navigationPaused = new Promise<void>((resolve) => { resumeNavigation = resolve; });
  let markRequestStarted!: () => void;
  const requestStarted = new Promise<void>((resolve) => { markRequestStarted = resolve; });
  await page.route((url) => url.pathname === "/en/projects", async (route) => {
    if (route.request().headers()["next-router-prefetch"]) return route.continue();
    markRequestStarted();
    await navigationPaused;
    await route.continue();
  });
  await page.goto("/en");

  const tabs = page.getByRole("navigation", { name: "Bottom navigation" });
  const home = tabs.getByRole("link", { name: "Home" });
  const products = tabs.getByRole("link", { name: "Projects" });
  const indicator = tabs.locator(".mobile-tab-indicator");
  await expect(products).toHaveCSS("-webkit-tap-highlight-color", "rgba(0, 0, 0, 0)");

  try {
    const before = (await indicator.boundingBox())!.x;
    await products.click();
    await requestStarted;
    await expect.poll(async () => (await indicator.boundingBox())!.x).toBeGreaterThan(before);
    await expect(home).toHaveAttribute("aria-current", "page");
    await expect(products).toHaveAttribute("data-selected", "");
  } finally {
    resumeNavigation();
  }

  await expect(page).toHaveURL(/\/projects$/, { timeout: 15_000 });
  await expect(products).toHaveAttribute("aria-current", "page");
  await page.goBack();
  await expect(home).toHaveAttribute("aria-current", "page");
  await expect(home).toHaveAttribute("data-selected", "");
});

test("command search recovers a failed source and restores focus on Escape", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let fail = true;
  await page.route("**/api/posts?kind=discussion", (route) =>
    fail ? route.fulfill({ status: 503, json: {} }) : route.continue());
  await page.goto("/en");
  const trigger = page.getByRole("button", { name: "Search", exact: true });
  const pressMotion = await trigger.evaluate((button) => {
    const style = getComputedStyle(button);
    return [style.getPropertyValue("--interaction-press-scale").trim(), style.getPropertyValue("--interaction-press-duration").trim()];
  });
  expect(pressMotion).toEqual([".98", "85ms"]);
  await trigger.focus();
  await page.keyboard.press("Enter");

  const dialog = page.getByRole("dialog");
  const dialogMotion = await dialog.evaluate((element) => {
    const style = getComputedStyle(element);
    return { duration: style.getPropertyValue("--dialog-enter-duration").trim(), transition: style.transitionDuration };
  });
  expect(dialogMotion.duration).toMatch(/^(?:180ms|0?\.18s)$/);
  expect(dialogMotion.transition).toContain("0.18s");
  const search = dialog.getByRole("searchbox");
  await expect(search).toBeFocused();
  await search.fill("همنوشت");
  await expect(dialog.getByRole("link", { name: "هم‌نوشت", exact: true })).toBeVisible();
  await expect(dialog.getByRole("status")).toHaveText("Some results could not be loaded.");
  fail = false;
  await dialog.getByRole("button", { name: "Try again" }).click();
  await expect(search).toBeFocused();
  await expect(search).toHaveValue("همنوشت");
  await expect(dialog.getByRole("link", { name: "هم‌نوشت", exact: true })).toBeVisible();
  await expect(dialog.getByRole("status")).toHaveCount(0);
  await search.fill("zzxyx");
  await expect(dialog.getByRole("status")).toHaveText("No results found.");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("discovery recovers after a failed request and can be filtered and sorted", async ({ page }) => {
  let fail = true;
  await page.route(/\/api\/projects(\?|$)/, (route) =>
    fail ? route.fulfill({ status: 503, json: {} }) : route.continue());
  await page.goto("/en#launches");
  const launches = page.getByRole("region", { name: "Discover projects" });
  await expect(launches.getByRole("alert")).toContainText("Could not load projects");
  fail = false;
  await launches.getByRole("button", { name: "Try again" }).click();
  await expect(launches.getByRole("button", { name: /^All/ })).toBeFocused();
  const allProjects = launches.getByRole("region", { name: "All projects" });
  await expect(allProjects.getByRole("heading", { name: "هم‌نوشت", exact: true })).toBeVisible();

  const sort = allProjects.getByRole("combobox", { name: "Sort projects" });
  await sort.click();
  await page.getByRole("option", { name: "Newest", exact: true }).click();
  await expect(sort).toContainText("Newest");
  await expect(allProjects.getByRole("heading", { name: "هم‌نوشت", exact: true })).toBeVisible();

  // One search narrows every row and the full list, and clearing it restores them.
  await launches.getByRole("searchbox", { name: "Search projects" }).fill("هم‌نوشت");
  const results = launches.getByRole("region", { name: "Results" });
  await expect(results.getByRole("article")).toHaveCount(1);
  await launches.getByRole("button", { name: "Clear filters" }).click();
  await expect(launches.getByRole("searchbox", { name: "Search projects" })).toHaveValue("");
  await expect(launches.getByRole("button", { name: /^All/ })).toBeFocused();
});

test("dark English home fits supported widths and suppresses decorative motion", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: "vhouse-locale", value: "en", url: baseURL! }]);
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto("/en");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await expect(page.locator("html")).toHaveCSS("color-scheme", "dark");
  await expect(page.getByRole("heading", { name: "هم‌نوشت", exact: true }).first()).toBeVisible();
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await expect(page.locator("header").getByRole("link", { name: "New project" })).toBeInViewport();
  }
  const orbit = page.locator('[class*="orbitMesh"]');
  await orbit.hover({ position: { x: 30, y: 30 }, force: true });
  await expect(orbit).toHaveCSS("transform", "none");
  const idea = page.locator('a[data-stage="idea"]');
  await idea.hover();
  for (const shape of await idea.locator("svg [class]").all()) {
    await expect(shape).toHaveCSS("transform", "none");
    await expect(shape).toHaveCSS("animation-name", "none");
  }
});

test("rankings respond to votes while respecting reduced motion", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: "vhouse-locale", value: "en", url: baseURL! }]);
  await page.clock.setFixedTime(new Date("2026-11-30T10:00:00Z"));
  const sample = {
    tagline: "پروژهٔ آزمایشی",
    description: "پروژهٔ آزمایشی رتبه‌بندی",
    category: "dev",
    stage: "live",
    website: "https://example.com/",
    tags: [],
    maker: { handle: "maker", name: "Maker" },
    art: "code",
    voted: false,
  };
  await page.route(/\/api\/projects(\?|$)/, (route) => route.fulfill({ json: [
    { ...sample, slug: "newer", name: "تازه‌تر", tags: ["TypeScript"], votes: 89, createdAt: "2026-11-30T09:00:00Z" },
    { ...sample, slug: "older", name: "قدیمی‌تر", art: "pixel", category: "design", tags: ["Canvas"], votes: 89, createdAt: "2026-11-29T09:00:00Z" },
    { ...sample, slug: "starting", name: "Newcomer", votes: 4, createdAt: "2026-11-29T08:00:00Z" },
    { ...sample, slug: "archive", name: "آرشیوی", votes: 125, createdAt: "2026-11-20T09:00:00Z" },
  ] }));
  await page.route("**/api/projects/older/vote", (route) => route.fulfill({ json: { votes: 90, voted: true } }));
  await page.goto("/en#launches");

  await expect(page.getByRole("region", { name: "Trending this week" })).toHaveCount(0);
  const allProjects = page.getByRole("region", { name: "All projects" });
  const winner = allProjects.locator("article[data-monthly-winner]");
  await expect(winner).toHaveCount(1);
  await expect(winner.getByRole("heading", { name: "تازه‌تر" })).toBeVisible();
  await expect(winner.getByText("#1", { exact: true })).toBeVisible();
  const card = allProjects.getByRole("article").filter({ has: page.getByRole("heading", { name: "قدیمی‌تر" }) });
  await expect(card.getByRole("group", { name: "Technologies used" })).toHaveText("Canvas");
  await expect(card.getByRole("link", { name: "Visit قدیمی‌تر website" })).toHaveAttribute("href", sample.website);
  const pixels = card.locator('[data-art-category="design"] [class*="pixels"]');
  await card.getByRole("link", { name: "قدیمی‌تر", exact: true }).hover();
  await expect(pixels).not.toHaveCSS("animation-name", "none");
  await card.getByRole("button", { name: /Vote for/ }).click();
  await expect(winner).toHaveCount(1);
  await expect(winner.getByRole("heading", { name: "قدیمی‌تر" })).toBeVisible();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await card.getByRole("link", { name: "قدیمی‌تر", exact: true }).hover();
  await expect(pixels).toHaveCSS("animation-name", "none");

  await page.goto("/en/projects");
  const projectWinner = page.locator("article[data-monthly-winner]");
  const newer = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "تازه‌تر" }) });
  await expect(newer.getByText("Rank Overall 2", { exact: true })).toBeVisible();
  await expect(projectWinner.getByRole("heading", { name: "تازه‌تر" })).toBeVisible();
  await page.getByRole("searchbox", { name: "Search projects" }).fill("تازه‌تر");
  await expect(page.getByRole("article")).toHaveCount(1);
  await expect(newer.getByText("Rank Overall 2", { exact: true })).toBeVisible();

  await page.route(/\/api\/projects(\?|$)/, (route) => route.fulfill({ json: [
    { ...sample, slug: "weekly", name: "تازهٔ هفته", votes: 50, createdAt: "2026-11-30T09:00:00Z" },
    { ...sample, slug: "runner-up", name: "Second place", votes: 44, createdAt: "2026-11-25T09:00:00Z" },
    { ...sample, slug: "earlier", name: "برگزیدهٔ ماه", votes: 120, createdAt: "2026-11-26T09:00:00Z" },
  ] }));
  await page.goto("/en#launches");
  // The monthly winner leads the month row, while the week row keeps this week's launches.
  const monthCards = page.getByRole("region", { name: "Top this month" }).getByRole("article");
  await expect(monthCards.first().getByRole("heading", { name: "برگزیدهٔ ماه" })).toBeVisible();
  await expect(monthCards.first().getByText("#1", { exact: true })).toBeVisible();
  const weekCards = page.getByRole("region", { name: "Hot this week" }).getByRole("article");
  await expect(weekCards).toHaveCount(1);
  await expect(weekCards.first().getByRole("heading", { name: "تازهٔ هفته" })).toBeVisible();
  await expect(winner).toHaveCount(1);
});

test("project discovery offers category filtering and ignores the legacy kind parameter", async ({ page }) => {
  await page.goto("/en/projects?kind=game");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Projects");
  await expect(page.getByRole("combobox", { name: "Category", exact: true })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Project type", exact: true })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "مدارگرد", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "هم‌نوشت", exact: true })).toBeVisible();
  await expect(page.getByRole("banner").getByRole("link", { name: "Launches", exact: true })).toHaveCount(0);
});

test("submission keeps category and type in controlled fields and stage keyboard accessible", async ({ page }) => {
  await page.request.post("/api/auth/login", { data: { email: "maker@vhouse.local", password: "VHouse-demo-2026" } });
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/en/submit");
  await expect(page.locator('[name="category"], [name="kind"], [name="businessCategory"]')).toHaveCount(0);
  const stage = page.getByRole("combobox", { name: "Development stage", exact: true });
  await stage.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("option", { name: "In development", exact: true }).click();
  await expect.poll(() => page.locator("form", { has: stage }).evaluate(form => new FormData(form as HTMLFormElement).get("stage"))).toBe("building");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("project discovery recovers failures and distinguishes an empty catalog", async ({ page }) => {
  let fail = true;
  const projects = [{
    slug: "hamnevesht",
    name: "هم‌نوشت",
    tagline: "A shared writing space",
    description: "A shared writing space",
    stage: "live",
    website: "https://example.com/",
    tags: [],
    maker: { handle: "maker", name: "Maker" },
    art: "code",
    votes: 0,
    voted: false,
    createdAt: "2026-11-30T09:00:00Z",
  }];
  await page.route(/\/api\/projects(\?|$)/, (route) =>
    route.fulfill(fail ? { status: 503, json: {} } : { json: projects }));
  await page.goto("/en/projects");
  await expect(page.getByRole("alert").filter({ hasText: "Could not load projects." })).toBeVisible();
  fail = false;
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(page.getByRole("heading", { name: "هم‌نوشت", exact: true })).toBeVisible();
  await page.getByRole("searchbox", { name: "Search projects" }).fill("nothing-matches-this-search-001");
  await expect(page.getByRole("status")).toContainText("No projects match");
  await page.getByRole("button", { name: "Clear filters", exact: true }).click();
  await expect(page.getByRole("heading", { name: "هم‌نوشت", exact: true })).toBeVisible();
  await page.unroute(/\/api\/projects(\?|$)/);
  await page.route(/\/api\/projects(\?|$)/, route => route.fulfill({ json: [] }));
  await page.reload();
  await expect(page.getByRole("status")).toContainText("No projects yet.");
  await expect(page.getByRole("button", { name: "Clear filters" })).toHaveCount(0);
});

for (const locale of ["fa", "en"]) {
  test(`opening dropdowns preserves the ${locale} sidebar inset and content position`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`/${locale}/projects`);
    await expect(page.locator("article[data-level]").first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const trigger = page.locator("main [data-slot=select-trigger]").first();
    const geometry = () => trigger.evaluate(el => {
      const main = document.querySelector("main")!.getBoundingClientRect();
      return [main.x, main.width, el.getBoundingClientRect().x];
    });
    for (const width of [1872, 920, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await trigger.scrollIntoViewIfNeeded();
      const before = await geometry();
      await trigger.click();
      await expect(page.locator("body[data-scroll-locked]")).toHaveCount(1);
      expect(await geometry()).toEqual(before);
      await page.keyboard.press("Escape");
      await expect(page.locator("body[data-scroll-locked]")).toHaveCount(0);
      expect(await geometry()).toEqual(before);
    }
  });
}
