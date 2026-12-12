import { expect, test } from "@playwright/test";

for (const [locale, submit, login, profile] of [
  ["en", "New project", "Sign in", "Profile"],
  ["fa", "پروژه جدید", "ورود", "پروفایل"],
]) {
  test(`header fits and follows session and avatar changes in ${locale}`, async ({ page, context, baseURL }) => {
    await context.addCookies([{ name: "vhouse-locale", value: locale, url: baseURL! }]);
    const maker = { name: "Mina", handle: "mina", avatarMimeType: "image/png" };
    let session: typeof maker | null = null;
    let broken = false;
    await page.route("**/api/auth/me", route => route.fulfill({ json: session }));
    await page.route("**/api/makers/mina/avatar?*", route => broken
      ? route.fulfill({ status: 404 })
      : route.fulfill({ path: "apps/web/public/brand/maker-mascot.png" }));
    const refresh = () => page.evaluate(() => window.dispatchEvent(new Event("vhouse:session")));
    await page.setViewportSize({ width: 320, height: 800 });
    const initialSession = page.waitForResponse(response => response.url().endsWith("/api/auth/me"));
    await page.goto("/");
    await initialSession;
    const header = page.locator(".site-header");
    const signIn = header.getByRole("link", { name: login, exact: true });
    const create = header.getByRole("link", { name: submit, exact: true });
    await expect(signIn).toHaveAttribute("href", "/login");
    await expect(signIn).toBeInViewport({ ratio: 1 });
    await expect(create).toHaveAttribute("href", "/submit");
    await expect(create.locator("svg.lucide-plus")).toBeVisible();
    await expect(create).toBeInViewport({ ratio: 1 });
    session = maker;
    await refresh();
    const account = header.getByRole("link", { name: profile, exact: true });
    await expect(account).toHaveAttribute("href", "/profile");
    const photo = account.locator("img");
    await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    for (const width of [320, 390, 421, 850, 851, 1101, 1440]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(create.locator("span")).toBeVisible({ visible: width > 850 });
      await expect(header.locator(".header-tools button:visible")).toHaveCount(3);
      await expect(account).toBeInViewport({ ratio: 1 });
      await expect(create).toBeInViewport({ ratio: 1 });
      expect(await header.evaluate(el => el.scrollWidth)).toBeLessThanOrEqual(width);
      if (width <= 850) await expect(create).toHaveCSS("width", "44px");
      await expect(create).toHaveCSS("height", "44px");
    }
    const previous = await photo.getAttribute("src");
    await refresh();
    await expect(photo).not.toHaveAttribute("src", previous!);
    broken = true;
    await refresh();
    await expect(account).toHaveText("M");
    session = { ...maker, name: "Sara", avatarMimeType: "" };
    await refresh();
    await expect(account).toHaveText("S");
    session = null;
    await refresh();
    await expect(signIn).toBeVisible();
  });
}

test("header presses release and respect reduced motion", async ({ page }) => {
  await page.goto("/");
  const search = page.locator(".search-trigger");
  const submit = page.locator(".header-submit");
  const nav = page.locator(".site-nav a").first();
  const background = await nav.evaluate(el => getComputedStyle(el).backgroundColor);
  await nav.hover();
  await expect(nav).not.toHaveCSS("background-color", background);
  await nav.evaluate(el => el.setAttribute("aria-disabled", "true"));
  await page.mouse.down();
  await expect(nav).toHaveCSS("scale", "none");
  await page.mouse.move(0, 0);
  await page.mouse.up();
  await search.focus();
  await page.keyboard.down("Space");
  await expect(search).toHaveCSS("scale", "0.98");
  await search.blur();
  await page.keyboard.up("Space");
  await expect(search).toHaveCSS("scale", "none");
  for (const reducedMotion of ["no-preference", "reduce"] as const) {
    await page.emulateMedia({ reducedMotion });
    await submit.hover();
    await page.mouse.down();
    await expect(submit).toHaveCSS("scale", reducedMotion === "reduce" ? "none" : "0.98");
    await expect(submit).toHaveCSS("transform", "none");
    await page.mouse.move(0, 0);
    await page.mouse.up();
    await expect(submit).toHaveCSS("scale", "none");
  }
});
