import { expect, test, type Route } from "@playwright/test";
import { DatabaseSync } from "node:sqlite";
import { resolve } from "node:path";

const profilePath = "/en/profile/edit";
const profileApi = "/api/auth/me";

test.beforeEach(async ({ context, baseURL }) => {
  await context.addCookies([{ name: "vhouse-locale", value: "en", url: baseURL! }]);
});

test("profile edits require an authenticated maker", async ({ page }) => {
  const response = await page.request.patch(profileApi, { data: { name: "نام تازه" } });
  expect(response.status()).toBe(401);

  await page.goto(profilePath);
  const main = page.getByRole("main");
  await expect(main.getByRole("link", { name: "Sign in", exact: true })).toHaveAttribute("href", "/en/login?next=%2Fprofile%2Fedit");
  await expect(main.getByRole("link", { name: "Back to profile" })).toHaveAttribute("href", "/en/profile");
  await expect(main.getByLabel("Display name")).toHaveCount(0);
});

test("a maker can retry a profile save and see the changes publicly", async ({ page, request }) => {
  const account = {
    name: "سازندهٔ آزمایشی",
    handle: "profile-browser-maker",
    email: "profile-browser-maker@example.test",
    password: "VHouse-demo-2026",
  };
  // Give this test a separate maker without sending a verification email.
  const db = new DatabaseSync(new URL(process.env.VHOUSE_TEST_DATABASE!));
  try {
    db.prepare(`INSERT INTO "User" (id, name, handle, email, passwordHash, socialLinks, aiStack)
      SELECT ?, ?, ?, ?, passwordHash, '{}', '[]' FROM "User" WHERE email = 'maker@vhouse.local'`)
      .run(account.handle, account.name, account.handle, account.email);
  } finally {
    db.close();
  }
  const session = await page.request.post("/api/auth/login", { data: { email: account.email, password: account.password } });
  expect(session.status()).toBe(200);

  const invalidName = await page.request.patch(profileApi, { data: { name: "  " } });
  expect(invalidName.status()).toBe(400);
  expect((await invalidName.json()).message).toContain("۲ تا ۸۰ نویسه");
  const invalidBio = await page.request.patch(profileApi, { data: { bio: "ب".repeat(501) } });
  expect(invalidBio.status()).toBe(400);
  expect((await invalidBio.json()).message).toContain("۵۰۰ نویسه");

  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/en/dashboard");
  await expect(page).toHaveURL("/en/profile");
  const main = page.getByRole("main");
  await main.getByRole("link", { name: "Edit profile" }).click();
  await expect(page).toHaveURL(profilePath);
  const name = main.getByLabel("Display name");
  const bio = main.getByLabel("Short description");
  const save = main.getByRole("button", { name: "Save changes" });
  await expect(name).toHaveValue(account.name);
  await expect(bio).toHaveValue("");
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

  const updatedProfile = {
    skills: "", lookingFor: "", availability: "not_looking", contactUrl: "https://example.test/contact",
    socialLinks: { github: "https://github.com/maker", telegram: "https://t.me/maker" },
    aiStack: [], avatarMimeType: "image/webp",
    name: "نام تازهٔ سازنده",
    handle: account.handle,
    bio: "برای تیم‌های کوچک ابزار توسعه می‌سازم.",
  };
  await name.fill(` ${updatedProfile.name} `);
  await bio.fill(updatedProfile.bio);
  await main.getByLabel("Public contact link").fill(updatedProfile.contactUrl);
  await main.getByLabel("GitHub", { exact: true }).fill(updatedProfile.socialLinks.github);
  await main.getByLabel("Telegram", { exact: true }).fill(updatedProfile.socialLinks.telegram);
  await main.locator('input[type="file"]').setInputFiles(resolve("apps/web/public/demo/ali.webp"));
  await expect(main.getByRole("button", { name: "Remove photo" })).toBeVisible();

  async function failOneSave(route: Route) {
    if (route.request().method() === "PATCH") {
      await route.fulfill({ status: 503 });
    } else {
      await route.fallback();
    }
  }
  await page.route(`**${profileApi}`, failOneSave);
  await save.click();
  await expect(main.getByRole("alert")).toHaveText("Changes could not be saved. Try again.");
  await expect(bio).toHaveValue(updatedProfile.bio);
  await page.unroute(`**${profileApi}`, failOneSave);

  const savedResponse = page.waitForResponse((response) => response.url().endsWith(profileApi) && response.request().method() === "PATCH");
  await save.click();
  const saved = await savedResponse;
  expect(saved.status()).toBe(200);
  expect(await saved.json()).toEqual(updatedProfile);
  expect(await saved.headerValue("set-cookie")).toBeNull();
  await expect(main.getByRole("status")).toHaveText("Profile saved.");
  await expect(main.locator('img[src*="/avatar?v="]')).toBeVisible();
  await expect(name).toHaveValue(updatedProfile.name);

  await page.reload();
  await expect(name).toHaveValue(updatedProfile.name);
  await expect(bio).toHaveValue(updatedProfile.bio);
  await page.getByRole("link", { name: "View public profile" }).click();
  await expect(page).toHaveURL(`/en/builders/${account.handle}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(updatedProfile.name);
  await expect(page.getByText(updatedProfile.bio, { exact: true })).toBeVisible();
  const links = main.getByRole("navigation", { name: "Public social links" });
  await expect(links.getByRole("link")).toHaveCount(2);
  await expect(links.getByRole("link", { name: "GitHub" })).toHaveAttribute("href", updatedProfile.socialLinks.github);
  await expect(links.getByRole("link", { name: "Telegram" })).toHaveAttribute("href", updatedProfile.socialLinks.telegram);
  await expect(main.getByRole("link", { name: "Contact", exact: true })).toHaveAttribute("href", updatedProfile.contactUrl);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  const portrait = main.locator('header img[src$="/avatar"]');
  await expect.poll(() => portrait.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);

  await main.getByRole("link", { name: "Edit profile" }).click();
  await expect(main.getByLabel("GitHub", { exact: true })).toHaveValue(updatedProfile.socialLinks.github);
  await main.getByLabel("GitHub", { exact: true }).clear();
  await save.click();
  await expect(main.getByRole("status")).toHaveText("Profile saved.");

  const newHandle = "profile-browser-renamed";
  const partialUpdate = await page.request.patch(profileApi, {
    data: { bio: "", handle: newHandle, email: "discard-this-email@example.test" },
  });
  expect(partialUpdate.status()).toBe(200);
  expect(await partialUpdate.json()).toEqual({ ...updatedProfile, socialLinks: { telegram: updatedProfile.socialLinks.telegram }, handle: newHandle, bio: "" });
  const login = await request.post("/api/auth/login", { data: { email: account.email, password: account.password } });
  expect(login.status()).toBe(200);
});
