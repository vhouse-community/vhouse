import { resolve } from "node:path";
import { expect, test } from "@playwright/test";

test("makers add store links to a project and remove them later", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: "vhouse-locale", value: "en", url: baseURL! }]);
  test.setTimeout(60_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const login = await page.request.post("/api/auth/login", { data: { email: "maker@vhouse.local", password: "VHouse-demo-2026" } });
  expect(login.ok()).toBeTruthy();
  await page.goto("/submit");
  await page.getByLabel("Project name").fill("Store links example");
  await page.getByLabel("Short description").fill("An app on every store");
  await page.getByLabel("About the project").fill("Example app listed on several Iranian and global stores.");
  await page.getByLabel("Add images").setInputFiles(resolve("apps/web/public/sections/projects-v2.webp"));
  await page.locator("summary", { hasText: "More details" }).click();
  const add = page.getByRole("button", { name: "Add a link" });
  const stores = ["https://play.google.com/store/apps/details?id=org.example.app", "https://cafebazaar.ir/app/org.example.app", "https://myket.ir/app/org.example.app", "https://apps.apple.com/app/id123456789"];
  for (const [index, url] of stores.entries()) {
    await add.click();
    await page.getByLabel(`Link ${index + 1}`, { exact: true }).fill(url);
  }
  await page.getByLabel("Label for link 4").fill("iPhone");
  await page.getByRole("button", { name: "Publish project" }).click();
  await expect(page).toHaveURL(/\/projects\//);
  for (const name of ["Google Play", "Bazaar", "Myket", "iPhone"]) {
    await expect(page.getByRole("link", { name, exact: true })).toBeVisible();
  }
  await expect(page.getByRole("link", { name: "Bazaar", exact: true })).toHaveAttribute("href", stores[1]);
  await page.locator('a[href^="/en/submit?edit="]').first().click();
  await expect(page.getByLabel("Link 2", { exact: true })).toHaveValue(stores[1]);
  await page.getByRole("button", { name: "Remove link 2" }).click();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page).toHaveURL(/\/projects\/[^?]+$/);
  await expect(page.getByRole("link", { name: "Bazaar", exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Myket", exact: true })).toBeVisible();
});
