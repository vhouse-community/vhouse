import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

test("other languages are optional by hand and visitors can read the original", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: "vhouse-locale", value: "en", url: baseURL! }]);
  const login = await page.request.post("/api/auth/login", {
    data: { email: "maker@vhouse.local", password: "VHouse-demo-2026" },
  });
  expect(login.ok()).toBeTruthy();
  const image = readFileSync(resolve("apps/web/public/sections/projects-v2.webp")).toString("base64");
  const persian = { tagline: "دفترچهٔ یادداشت آرام", description: "یادداشت‌های روزانه را مرتب نگه می‌دارد." };
  const response = await page.request.post("/api/projects", { data: {
    name: "Quiet notebook", ...persian, category: "other", stage: "building", tags: ["یادداشت", "React"], links: [{ url: "https://example.com/guide", label: "راهنما" }],
    aiStack: [{ id: "skill/1", kind: "skill", name: "بازبینی کد", notes: "برای بررسی تغییرها" }], images: [{ data: image, kind: "cover" }],
  } });
  expect(response.status(), await response.text()).toBe(201);
  const { slug } = await response.json();

  await page.goto(`/en/projects/${slug}`);
  await expect(page.getByText(persian.tagline)).toBeVisible();
  await expect(page.getByRole("button", { name: "Show original" })).toHaveCount(0);

  await page.goto(`/en/submit?edit=${slug}`);
  const section = page.locator("details", { hasText: "Other languages" });
  await expect(section).not.toHaveAttribute("open");
  await section.locator("summary").click();
  await expect(section.getByRole("group")).toHaveCount(2);
  const english = section.getByRole("group", { name: "English" });
  await english.getByLabel("Short description").fill("A quiet notebook");
  await english.getByLabel("Project name").fill("Still pages");
  await english.getByLabel("Tags").fill("Notes, React");
  await english.getByLabel("Link title: راهنما").fill("Guide");
  await english.getByLabel("Skill name: بازبینی کد").fill("Code review");
  await english.getByLabel("How بازبینی کد was used").fill("Checking changes");
  await english.getByLabel("About the project").fill("Keeps your daily notes in order.");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page).toHaveURL(new RegExp(`/en/projects/${slug}$`));

  await expect(page.getByText("A quiet notebook")).toBeVisible();
  await expect(page.getByText("Translated from Persian")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Still pages");
  await expect(page.getByRole("region", { name: "Technology stack" })).toContainText("Notes");
  await expect(page.getByRole("link", { name: "Guide", exact: true })).toBeVisible();
  const setup = page.getByRole("region", { name: "AI setup" });
  await expect(setup).toContainText("Code review");
  await expect(setup).toContainText("Checking changes");
  await page.getByRole("button", { name: "Show original" }).click();
  await expect(setup).toContainText("برای بررسی تغییرها");
  await expect(page.getByText(persian.description)).toBeVisible();
  await expect(page.getByText(persian.tagline)).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Quiet notebook");
  await expect(page.getByRole("link", { name: "راهنما", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Show translation" }).click();
  await expect(page.getByText("Keeps your daily notes in order.")).toBeVisible();
});
