import { expect, test } from "@playwright/test";

test("mobile navigation and launch jump follow the keyboard reading order", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "رفتن به محتوای اصلی" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();

  const openMenu = page.getByRole("button", { name: "باز کردن منو" });
  await openMenu.focus();
  await page.keyboard.press("Enter");
  const menu = page.getByRole("navigation", { name: "منوی اصلی" });
  await page.keyboard.press("Tab");
  await expect(menu.getByRole("link", { name: "تازه‌ها" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(openMenu).toBeFocused();

  await page.getByRole("link", { name: "تازه‌های این هفته" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("region", { name: "تازه‌های این هفته" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "همه پروژه‌ها" })).toBeFocused();
});

test("command search recovers a failed source and restores focus on Escape", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let fail = true;
  await page.route("**/api/posts?kind=discussion", (route) =>
    fail ? route.fulfill({ status: 503, json: {} }) : route.continue());
  await page.goto("/");
  const trigger = page.getByRole("button", { name: "جست‌وجو", exact: true });
  await trigger.focus();
  await page.keyboard.press("Enter");

  const dialog = page.getByRole("dialog");
  const search = dialog.getByRole("searchbox");
  await expect(search).toBeFocused();
  await search.fill("همنوشت");
  await expect(dialog.getByRole("link", { name: "هم‌نوشت", exact: true })).toBeVisible();
  await expect(dialog.getByRole("status")).toHaveText("بعضی از نتیجه‌ها بارگذاری نشدن.");
  fail = false;
  await dialog.getByRole("button", { name: "دوباره امتحان کن" }).click();
  await expect(search).toBeFocused();
  await expect(search).toHaveValue("همنوشت");
  await expect(dialog.getByRole("link", { name: "هم‌نوشت", exact: true })).toBeVisible();
  await expect(dialog.getByRole("status")).toHaveCount(0);
  await search.fill("zzxyx");
  await expect(dialog.getByRole("status")).toHaveText("نتیجه‌ای پیدا نشد.");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("weekly launches recover after a failed request and can be sorted", async ({ page }) => {
  let fail = true;
  await page.route("**/api/projects", (route) =>
    fail ? route.fulfill({ status: 503, json: {} }) : route.continue());
  await page.goto("/#launches");
  const launches = page.getByRole("region", { name: "تازه‌های این هفته" });
  await expect(launches.getByRole("alert")).toContainText("پروژه‌ها بارگذاری نشدن");
  fail = false;
  await launches.getByRole("button", { name: "دوباره امتحان کن" }).click();
  await expect(launches.getByRole("button", { name: "همه", exact: true })).toBeFocused();
  await expect(launches.getByRole("heading", { name: "هم‌نوشت", exact: true })).toBeVisible();

  const sort = launches.getByRole("combobox", { name: "مرتب‌سازی پروژه‌ها" });
  await sort.selectOption("new");
  await expect(sort).toHaveValue("new");
  await expect(launches.getByRole("heading", { name: "هم‌نوشت", exact: true })).toBeVisible();
});

test("dark RTL home fits supported widths and suppresses decorative motion", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "fa");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("html")).toHaveCSS("color-scheme", "dark");
  await expect(page.getByRole("heading", { name: "هم‌نوشت", exact: true })).toBeVisible();
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await expect(page.locator("header").getByRole("link", { name: "معرفی محصول" })).toBeInViewport();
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

test("the weekly hot carousel is paused for the December 1 Tehran day", async ({ page }) => {
  await page.route("**/api/projects", (route) => route.fulfill({ json: [{
    slug: "week-project", name: "پروژهٔ هفته", tagline: "نمونه برای توقف اسلایدر",
    description: "", category: "dev", stage: "live", website: "https://example.com/",
    tags: [], maker: { handle: "maker", name: "سازنده", bio: "" }, art: "code",
    votes: 35, voted: false, createdAt: "2026-11-30T09:00:00Z",
  }] }));
  await page.clock.setFixedTime(new Date("2026-12-01T20:29:59Z"));
  await page.goto("/#launches");
  await expect(page.getByRole("heading", { name: "پروژهٔ هفته" })).toBeVisible();
  const spotlight = page.getByRole("region", { name: "داغ‌های هفته" });
  await expect(spotlight).toHaveCount(0);
  await page.clock.setFixedTime(new Date("2026-12-01T20:30:00Z"));
  await page.reload();
  await expect(spotlight).toBeVisible();
});

test("weekly spotlight and global rank respond to votes while respecting reduced motion", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-30T10:00:00Z"));
  const sample = {
    tagline: "پروژهٔ آزمایشی",
    description: "پروژهٔ آزمایشی رتبه‌بندی",
    category: "dev",
    stage: "live",
    website: "https://example.com/",
    tags: [],
    maker: { handle: "maker", name: "سازنده" },
    art: "code",
    voted: false,
  };
  await page.route("**/api/projects", (route) => route.fulfill({ json: [
    { ...sample, slug: "newer", name: "تازه‌تر", tags: ["TypeScript"], votes: 89, createdAt: "2026-11-30T09:00:00Z" },
    { ...sample, slug: "older", name: "قدیمی‌تر", art: "pixel", category: "design", tags: ["Canvas"], votes: 89, createdAt: "2026-11-29T09:00:00Z" },
    { ...sample, slug: "starting", name: "نوپا", votes: 4, createdAt: "2026-11-29T08:00:00Z" },
    { ...sample, slug: "archive", name: "آرشیوی", votes: 125, createdAt: "2026-11-20T09:00:00Z" },
  ] }));
  await page.route("**/api/projects/older/vote", (route) => route.fulfill({ json: { votes: 90, voted: true } }));
  await page.goto("/#launches");

  const winner = page.locator("article[data-monthly-winner]");
  await expect(winner).toHaveCount(1);
  await expect(winner.getByRole("heading", { name: "تازه‌تر" })).toBeVisible();
  await expect(winner.getByText("#1", { exact: true })).toBeVisible();
  const spotlight = page.getByRole("region", { name: "داغ‌های هفته" });
  const contenders = spotlight.getByRole("group", { name: "انتخاب پروژهٔ داغ" });
  await expect(contenders.getByRole("button")).toHaveCount(2);
  await expect(contenders.getByRole("button", { name: /تازه‌تر/ })).toHaveAttribute("aria-pressed", "true");
  await expect(contenders.locator("svg")).toHaveCount(2);
  await expect(spotlight.getByRole("img", { name: "تصویر پروژهٔ تازه‌تر" })).toBeVisible();
  await expect(spotlight.getByRole("group", { name: "فناوری‌های استفاده‌شده" })).toHaveText("TypeScript");
  const crest = spotlight.locator("[data-crest-level]");
  const plates = crest.locator("[data-crest-plate]");
  await crest.scrollIntoViewIfNeeded();
  await expect(crest).toHaveAttribute("data-category", "dev");
  await expect(plates).toHaveCount(3);
  await expect(plates.first()).not.toHaveCSS("animation-name", "none");

  const contender = contenders.getByRole("button", { name: /قدیمی‌تر/ });
  await spotlight.getByRole("button", { name: "پروژهٔ بعدی" }).click();
  await expect(spotlight.getByRole("img", { name: "تصویر پروژهٔ قدیمی‌تر" })).toBeVisible();
  await spotlight.getByRole("button", { name: "پروژهٔ قبلی" }).click();
  await contender.focus();
  await page.keyboard.press("Enter");
  await expect(contender).toHaveAttribute("aria-pressed", "true");
  await expect(spotlight.getByRole("link", { name: "دیدن پروژه" })).toHaveAttribute("href", "/projects/older");
  await expect(crest).toHaveAttribute("data-category", "design");
  const card = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "قدیمی‌تر" }) });
  await expect(card.getByRole("group", { name: "فناوری‌های استفاده‌شده" })).toHaveText("Canvas");
  await expect(card.getByRole("link", { name: "وب‌سایت قدیمی‌تر" })).toHaveAttribute("href", sample.website);
  const pixels = card.locator('[data-art-category="design"] [class*="pixels"]');
  await card.getByRole("link", { name: "دیدن قدیمی‌تر" }).hover();
  await expect(pixels).not.toHaveCSS("animation-name", "none");
  await card.getByRole("button", { name: /رأی به/ }).click();
  await expect(winner).toHaveCount(1);
  await expect(winner.getByRole("heading", { name: "قدیمی‌تر" })).toBeVisible();
  await expect(spotlight.getByText("رتبهٔ هفته 1", { exact: true })).toBeVisible();
  await expect(spotlight.getByText("درخشان", { exact: true })).toBeVisible();
  await expect(spotlight.getByText("35 رأی تا سطح ۵", { exact: true })).toBeVisible();
  await expect(plates).toHaveCount(4);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(spotlight.locator("[data-hot-fire] canvas")).toHaveCount(0);
  await expect(plates.first()).toHaveCSS("animation-name", "none");
  await card.getByRole("link", { name: "دیدن قدیمی‌تر" }).hover();
  await expect(pixels).toHaveCSS("animation-name", "none");

  await page.goto("/projects");
  const newer = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "تازه‌تر" }) });
  await expect(newer.getByText("رتبهٔ کل 2", { exact: true })).toBeVisible();
  await expect(winner.getByRole("heading", { name: "تازه‌تر" })).toBeVisible();
  await page.getByRole("searchbox", { name: "جست‌وجوی محصولات" }).fill("تازه‌تر");
  await expect(page.getByRole("article")).toHaveCount(1);
  await expect(newer.getByText("رتبهٔ کل 2", { exact: true })).toBeVisible();

  await page.route("**/api/projects", (route) => route.fulfill({ json: [
    { ...sample, slug: "weekly", name: "تازهٔ هفته", votes: 50, createdAt: "2026-11-30T09:00:00Z" },
    { ...sample, slug: "earlier", name: "برگزیدهٔ ماه", votes: 120, createdAt: "2026-11-26T09:00:00Z" },
  ] }));
  await page.goto("/#launches");
  await expect(page.getByRole("region", { name: "پروژهٔ برتر این ماه" }).getByText("#1", { exact: true })).toBeVisible();
  await expect(winner).toHaveCount(1);
});

test("project type and category filters show the matching screenshot cards", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/projects?kind=game");
  const type = page.getByRole("combobox", { name: "نوع پروژه" });
  await expect(type).toContainText("بازی");
  const game = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "مدارگرد" }) });
  await expect(game.locator('img[src="/previews/madar.webp"]')).toBeVisible();
  await expect(game.getByRole("link", { name: /نیما کدخدا/ })).toBeVisible();
  await expect(game.getByRole("group", { name: "فناوری‌های استفاده‌شده" })).toContainText("Godot");
  await expect(game.getByRole("button", { name: /رأی به.*106/ })).toBeVisible();
  await expect(game.getByRole("img", { name: "ردهٔ درآمد آزمایشی ۴ از ۵" })).toBeVisible();
  await expect(game.getByText("$800", { exact: true })).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(3);

  await type.press("ArrowDown");
  await page.getByRole("option", { name: "اپ موبایل", exact: true }).click();
  await page.getByRole("combobox", { name: "دسته‌بندی" }).click();
  await page.getByRole("option", { name: "طراحی", exact: true }).click();
  const mobile = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "سفرک" }) });
  await expect(page.getByRole("article")).toHaveCount(1);
  await expect(mobile.locator('img[src="/previews/safar.webp"]')).toBeVisible();
  await mobile.getByRole("heading", { name: "سفرک" }).click();
  const back = page.getByRole("link", { name: "همه پروژه‌ها" });
  await expect(back).toBeVisible();
  const headerPreceded = await back.evaluate((link) => Boolean(link.compareDocumentPosition(
    document.querySelector("main h1")!,
  ) & Node.DOCUMENT_POSITION_FOLLOWING));
  expect(headerPreceded).toBe(true);
  await expect(page.getByRole("navigation", { name: "بخش‌های پروژه" })).toBeVisible();
  await expect(page.locator("[data-crest-apex]")).toBeVisible();
  await expect(page.getByRole("img", { name: "برنامهٔ سفر و نقشهٔ مکان‌های ذخیره‌شده در سفرک" })).toBeVisible();
  await page.getByRole("button", { name: "طبیعت و مسیرهای گردش" }).click();
  const photo = page.getByRole("img", { name: "طبیعت و مسیرهای گردش" });
  await expect(photo).toBeVisible();
  await expect.poll(() => photo.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  await expect(page.getByRole("img", { name: /ماه ۶، \$400/ })).toBeVisible();
  const thread = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "بازخورد آزمایشی برای سفرک" }) });
  await thread.getByText("۲ پاسخ").click();
  await expect(thread.getByRole("list", { name: "پاسخ‌ها" }).getByRole("listitem")).toHaveCount(2);
});
