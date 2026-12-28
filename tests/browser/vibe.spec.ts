import { expect, test } from "@playwright/test";

test("cup follows remote ranks, keeps focus and locks at the server deadline", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  let overtaken = false;
  let closed = false;
  const entry = (slug: string, votes: number) => ({
    slug, name: slug, tagline: "یک پروژه برای آزمایش", maker: { handle: slug, name: slug },
    votes, voted: false, canVote: true, mine: false, imageUrl: null,
  });
  await page.route("**/api/vibe", route => route.fulfill({ json: {
    startsAt: "2026-12-25T20:30:00Z", endsAt: "2027-01-01T20:30:00Z",
    now: closed ? "2027-01-01T20:30:00Z" : "2026-12-27T20:30:00Z",
    signedIn: false, choices: [], entries: overtaken
      ? [entry("blue", 3), entry("green", 2)] : [entry("green", 2), entry("blue", 1)],
  } }));
  await page.goto("/en/vibe?pick=blue");
  const first = page.locator("li[id^=cup-]").first();
  await expect(first).toHaveId("cup-green");
  const vote = page.locator("#cup-blue button[aria-label^='Vote']");
  await vote.focus();
  overtaken = true;
  await expect(first).toHaveId("cup-blue", { timeout: 12_000 });
  await expect(vote).toBeFocused();
  await expect(vote).toHaveText("3");
  closed = true;
  await expect(vote).toHaveAttribute("aria-disabled", "true", { timeout: 12_000 });
  await expect(page.getByText("Enter a project")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test("Persian cup explains existing entries and uses the Persian calendar", async ({ page, baseURL }) => {
  await page.context().addCookies([{ name: "vhouse-locale", value: "fa", url: baseURL! }]);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/vibe");
  await expect(page.getByRole("heading", { name: "جام وایب‌کد" })).toBeVisible();
  await expect(page.locator("main time").first()).toContainText(/۱۴[۰-۹]+/);
  await page.getByText("شرایط شرکت و رأی‌دادن").click();
  await expect(page.getByText(/پروژه‌های قبلی خودکار/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test("home banner counts down on the server clock and links to the Persian cup", async ({ page, baseURL }) => {
  await page.context().addCookies([{ name: "vhouse-locale", value: "fa", url: baseURL! }]);
  await page.setViewportSize({ width: 320, height: 760 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("**/api/vibe/schedule", route => route.fulfill({ json: {
    startsAt: "2026-12-25T20:30:00Z", endsAt: "2027-01-01T20:30:00Z", now: "2026-12-28T19:00:00Z",
  } }));
  await page.goto("/");
  const banner = page.locator("a[data-vibe-banner]");
  await expect(banner).toContainText("۲۰ دلار");
  await expect(banner).toContainText("روز");
  const initial = await banner.innerText();
  await expect.poll(() => banner.innerText()).not.toBe(initial);
  expect(await banner.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await banner.press("Enter");
  await expect(page).toHaveURL(/\/vibe$/);
  await expect(page.getByRole("heading", { name: "جام وایب‌کد" })).toBeVisible();
});

test("home removes the cup banner at the deadline", async ({ page }) => {
  await page.route("**/api/vibe/schedule", route => route.fulfill({ json: {
    startsAt: "2026-12-25T20:30:00Z", endsAt: "2027-01-01T20:30:00Z", now: "2027-01-01T20:29:55Z",
  } }));
  await page.goto("/en", { waitUntil: "domcontentloaded" });
  const banner = page.locator("a[data-vibe-banner]");
  await expect(banner).toHaveAttribute("href", "/en/vibe");
  await expect(banner).toContainText("$20");
  await expect(banner).toHaveCount(0, { timeout: 10000 });
});

test("owner can cancel, replace and withdraw a cup entry in Persian", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const choices = [{ slug: "first", name: "دفتر" }, { slug: "next", name: "مدار" }];
  const changes: unknown[] = [];
  let current = 0;
  await page.route(/\/api\/vibe(?:\/entries\/change)?$/, async route => {
    if (route.request().method() === "POST") {
      changes.push(route.request().postDataJSON());
      current++;
    }
    await route.fulfill({ json: {
      now: "2026-12-27T20:30:00Z", startsAt: "2026-12-25T20:30:00Z", endsAt: "2027-01-01T20:30:00Z",
      signedIn: true, choices, entries: current > 1 ? [] : [{
        ...choices[current], entryId: "entry-" + current, mine: true, votes: current ? 0 : 17,
        voted: false, canVote: false, tagline: "نمونه", maker: { handle: "sample" }, imageUrl: null,
      }],
    } });
  });
  await page.goto("/fa/vibe");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("انصراف از جام").click();
  await expect(page.getByText(/تمام رأی‌های این پروژه/)).toContainText("۱۷ رأی");
  await button("حفظ پروژهٔ فعلی").click();
  expect(changes).toEqual([]);
  await button("تعویض پروژه").click();
  await page.getByRole("combobox", { name: "پروژهٔ تو" }).click();
  await page.getByRole("option", { name: "مدار" }).click();
  await page.getByRole("checkbox", { name: /هوش مصنوعی/ }).check();
  await button("تأیید تعویض پروژه").click();
  await expect(page.locator("#cup-next")).toContainText("۰");
  await expect(page.locator("#cup-first")).toHaveCount(0);
  await button("انصراف از جام").click();
  await button("تأیید انصراف از جام").click();
  await expect(button("ثبت پروژه در جام")).toBeVisible();
  expect(changes).toEqual([
    { action: "replace", entryId: "entry-0", slug: "next" },
    { action: "withdraw", entryId: "entry-1" },
  ]);
});
