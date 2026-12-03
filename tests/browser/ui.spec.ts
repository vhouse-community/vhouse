import { expect, test } from "@playwright/test";

test("mobile profile tab and launch jump support keyboard navigation", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to main content" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();

  const tabs = page.getByRole("navigation", { name: "Bottom navigation" });
  await expect(tabs).toBeInViewport();
  await expect(tabs.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
  await page.getByRole("link", { name: "This week's launches" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("region", { name: "This week's launches" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "All projects" })).toBeFocused();
  await tabs.getByRole("link", { name: "Products" }).click();
  await expect(page).toHaveURL(/\/projects$/);
  await expect(tabs.getByRole("link", { name: "Products" })).toHaveAttribute("aria-current", "page");
  const profile = tabs.getByRole("link", { name: "Profile" });
  await profile.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/profile$/);
  await expect(profile).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("main").getByRole("link", { name: "Sign in", exact: true })).toBeVisible();
  await page.getByRole("navigation", { name: "More sections" }).getByRole("link", { name: "Resources" }).click();
  await expect(page).toHaveURL(/\/resources$/);
  await expect(profile).toHaveAttribute("aria-current", "location");
});

test("mobile navigation moves the indicator while the destination is loading", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let resumeNavigation!: () => void;
  const navigationPaused = new Promise<void>((resolve) => { resumeNavigation = resolve; });
  let markRequestStarted!: () => void;
  const requestStarted = new Promise<void>((resolve) => { markRequestStarted = resolve; });
  await page.route((url) => url.pathname === "/projects", async (route) => {
    if (route.request().headers()["next-router-prefetch"]) return route.continue();
    markRequestStarted();
    await navigationPaused;
    await route.continue();
  });
  await page.goto("/");

  const tabs = page.getByRole("navigation", { name: "Bottom navigation" });
  const home = tabs.getByRole("link", { name: "Home" });
  const products = tabs.getByRole("link", { name: "Products" });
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
  await page.goto("/");
  const trigger = page.getByRole("button", { name: "Search", exact: true });
  await trigger.focus();
  await page.keyboard.press("Enter");

  const dialog = page.getByRole("dialog");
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

test("weekly launches recover after a failed request and can be sorted", async ({ page }) => {
  let fail = true;
  await page.route("**/api/projects", (route) =>
    fail ? route.fulfill({ status: 503, json: {} }) : route.continue());
  await page.goto("/#launches");
  const launches = page.getByRole("region", { name: "This week's launches" });
  await expect(launches.getByRole("alert")).toContainText("Could not load projects");
  fail = false;
  await launches.getByRole("button", { name: "Try again" }).click();
  await expect(launches.getByRole("button", { name: "All", exact: true })).toBeFocused();
  await expect(launches.getByRole("heading", { name: "هم‌نوشت", exact: true })).toBeVisible();

  const sort = launches.getByRole("combobox", { name: "Sort projects" });
  await sort.click();
  await page.getByRole("option", { name: "Newest", exact: true }).click();
  await expect(sort).toContainText("Newest");
  await expect(launches.getByRole("heading", { name: "هم‌نوشت", exact: true })).toBeVisible();
});

test("dark English home fits supported widths and suppresses decorative motion", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await expect(page.locator("html")).toHaveCSS("color-scheme", "dark");
  await expect(page.getByRole("heading", { name: "هم‌نوشت", exact: true })).toBeVisible();
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await expect(page.locator("header").getByRole("link", { name: "List a product" })).toBeInViewport();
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

test("rankings respond to votes while respecting reduced motion", async ({ page }) => {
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
  await page.route("**/api/projects", (route) => route.fulfill({ json: [
    { ...sample, slug: "newer", name: "تازه‌تر", tags: ["TypeScript"], votes: 89, createdAt: "2026-11-30T09:00:00Z" },
    { ...sample, slug: "older", name: "قدیمی‌تر", art: "pixel", category: "design", tags: ["Canvas"], votes: 89, createdAt: "2026-11-29T09:00:00Z" },
    { ...sample, slug: "starting", name: "Newcomer", votes: 4, createdAt: "2026-11-29T08:00:00Z" },
    { ...sample, slug: "archive", name: "آرشیوی", votes: 125, createdAt: "2026-11-20T09:00:00Z" },
  ] }));
  await page.route("**/api/projects/older/vote", (route) => route.fulfill({ json: { votes: 90, voted: true } }));
  await page.goto("/#launches");

  await expect(page.getByRole("region", { name: "Trending this week" })).toHaveCount(0);
  const winner = page.locator("article[data-monthly-winner]");
  await expect(winner).toHaveCount(1);
  await expect(winner.getByRole("heading", { name: "تازه‌تر" })).toBeVisible();
  await expect(winner.getByText("#1", { exact: true })).toBeVisible();
  const card = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "قدیمی‌تر" }) });
  await expect(card.getByRole("group", { name: "Technologies used" })).toHaveText("Canvas");
  await expect(card.getByRole("link", { name: "Website قدیمی‌تر" })).toHaveAttribute("href", sample.website);
  const pixels = card.locator('[data-art-category="design"] [class*="pixels"]');
  await card.getByRole("link", { name: "View قدیمی‌تر" }).hover();
  await expect(pixels).not.toHaveCSS("animation-name", "none");
  await card.getByRole("button", { name: /Vote for/ }).click();
  await expect(winner).toHaveCount(1);
  await expect(winner.getByRole("heading", { name: "قدیمی‌تر" })).toBeVisible();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await card.getByRole("link", { name: "View قدیمی‌تر" }).hover();
  await expect(pixels).toHaveCSS("animation-name", "none");

  await page.goto("/projects");
  const newer = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "تازه‌تر" }) });
  await expect(newer.getByText("Rank Overall 2", { exact: true })).toBeVisible();
  await expect(winner.getByRole("heading", { name: "تازه‌تر" })).toBeVisible();
  await page.getByRole("searchbox", { name: "Search products" }).fill("تازه‌تر");
  await expect(page.getByRole("article")).toHaveCount(1);
  await expect(newer.getByText("Rank Overall 2", { exact: true })).toBeVisible();

  await page.route("**/api/projects", (route) => route.fulfill({ json: [
    { ...sample, slug: "weekly", name: "تازهٔ هفته", votes: 50, createdAt: "2026-11-30T09:00:00Z" },
    { ...sample, slug: "earlier", name: "برگزیدهٔ ماه", votes: 120, createdAt: "2026-11-26T09:00:00Z" },
  ] }));
  await page.goto("/#launches");
  await expect(page.getByRole("region", { name: "Top project this month" }).getByText("#1", { exact: true })).toBeVisible();
  await expect(winner).toHaveCount(1);
});

test("project type and category filters show the matching screenshot cards", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/projects?kind=game");
  const type = page.getByRole("combobox", { name: "Project type" });
  await expect(type).toContainText("Game");
  const game = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "مدارگرد" }) });
  await expect(game.locator('img[src="/previews/madar.webp"]')).toBeVisible();
  await expect(game.getByRole("link", { name: /نیما کدخدا/ })).toBeVisible();
  await expect(game.getByRole("group", { name: "Technologies used" })).toContainText("Godot");
  await expect(game.getByRole("button", { name: /Vote for.*106/ })).toBeVisible();
  await expect(game.getByRole("img", { name: "Sample revenue tier 4 of 5" })).toBeVisible();
  await expect(game.getByText("$800", { exact: true })).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(3);

  await type.press("ArrowDown");
  await page.getByRole("option", { name: "Mobile app", exact: true }).click();
  await page.getByRole("combobox", { name: "Category" }).click();
  await page.getByRole("option", { name: "Design", exact: true }).click();
  const mobile = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "سفرک" }) });
  await expect(page.getByRole("article")).toHaveCount(1);
  await expect(mobile.locator('img[src="/previews/safar.webp"]')).toBeVisible();
  await mobile.getByRole("heading", { name: "سفرک" }).click();
  const back = page.getByRole("link", { name: "All projects" });
  await expect(back).toBeVisible();
  const headerPreceded = await back.evaluate((link) => Boolean(link.compareDocumentPosition(
    document.querySelector("main h1")!,
  ) & Node.DOCUMENT_POSITION_FOLLOWING));
  expect(headerPreceded).toBe(true);
  await expect(page.getByRole("navigation", { name: "Project sections" })).toBeVisible();
  await expect(page.locator("[data-crest-apex]")).toBeVisible();
  await expect(page.getByRole("img", { name: "Safar travel planner and saved places map" })).toBeVisible();
  await page.getByRole("button", { name: "Nature and hiking trails" }).click();
  const photo = page.getByRole("img", { name: "Nature and hiking trails" });
  await expect(photo).toBeVisible();
  await expect.poll(() => photo.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  await expect(page.getByRole("img", { name: /Month 6, \$400/ })).toBeVisible();
  const thread = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "بازخورد آزمایشی برای سفرک" }) });
  await thread.getByText("2 replies").click();
  await expect(thread.getByRole("list", { name: "Replies" }).getByRole("listitem")).toHaveCount(2);
});

test("custom selects support keyboard, optional reset and form values", async ({ page }) => {
  await page.request.post("/api/auth/login", { data: { email: "maker@shipir.local", password: "ShipIR-demo-2026" } });
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/submit");
  const category = page.getByRole("combobox", { name: "Category", exact: true });
  await expect(category).toHaveAttribute("aria-required", "true");
  await page.getByLabel("Product name", { exact: true }).fill("Select validation check");
  await page.getByLabel("Short description", { exact: true }).fill("A project for checking validation");
  await page.getByLabel("About the product", { exact: true }).fill("Checking required category selection and keyboard focus.");
  await page.getByRole("button", { name: "Publish product", exact: true }).click();
  await expect(category).toHaveAttribute("aria-invalid", "true");
  await expect(category).toBeFocused();
  await category.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("option", { name: "Developer tools", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(category).toBeFocused();
  await expect.poll(() => page.locator("form").evaluate((form: HTMLFormElement) => new FormData(form).get("category"))).toBe("dev");
  const kind = page.getByRole("combobox", { name: "Project type", exact: true });
  await kind.click();
  await page.getByRole("option", { name: "Mobile app", exact: true }).click();
  await expect.poll(() => page.locator("form").evaluate((form: HTMLFormElement) => new FormData(form).get("kind"))).toBe("mobile");
  await kind.click();
  await page.getByRole("option", { name: "Unspecified", exact: true }).click();
  await expect.poll(() => page.locator("form").evaluate((form: HTMLFormElement) => new FormData(form).get("kind"))).toBe("");
  await kind.click();
  const list = page.getByRole("listbox");
  await expect(list).toBeVisible();
  const box = await list.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(320);
  await page.keyboard.press("Escape");
  await expect(kind).toBeFocused();
  expect(await page.locator('select:not([aria-hidden="true"])').count()).toBe(0);
  for (const native of await page.locator("select").all()) {
    const hiddenBox = await native.boundingBox();
    expect(hiddenBox?.width ?? 0).toBeLessThanOrEqual(1);
    expect(hiddenBox?.height ?? 0).toBeLessThanOrEqual(1);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("product discovery recovers failures and distinguishes an empty catalog", async ({ page }) => {
  let fail = true;
  await page.route("**/api/projects", route => fail ? route.fulfill({ status: 503, json: {} }) : route.continue());
  await page.goto("/projects");
  await expect(page.getByRole("alert").filter({ hasText: "Could not load projects." })).toBeVisible();
  fail = false;
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(page.getByRole("heading", { name: "هم‌نوشت", exact: true })).toBeVisible();
  await page.getByRole("searchbox", { name: "Search products" }).fill("nothing-matches-this-search-001");
  await expect(page.getByRole("status")).toContainText("No projects match");
  await page.getByRole("button", { name: "Clear filters", exact: true }).click();
  await expect(page.getByRole("heading", { name: "هم‌نوشت", exact: true })).toBeVisible();
  await page.unroute("**/api/projects");
  await page.route("**/api/projects", route => route.fulfill({ json: [] }));
  await page.reload();
  await expect(page.getByRole("status")).toContainText("No products yet.");
  await expect(page.getByRole("button", { name: "Clear filters" })).toHaveCount(0);
});
