import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 320, height: 700 }, contextOptions: { reducedMotion: "reduce" } });

test("guest writing links keep the intended local sign-in destination", async ({ page }) => {
  await page.goto("/en/blog");
  await page.getByRole("link", { name: "Write a blog", exact: true }).click({ timeout: 5000 });
  await expect(page.getByRole("link", { name: "Sign in to continue" })).toHaveAttribute("href", "/en/login?next=%2Fdashboard%2Fblogs%2Fnew");
  await page.goto("/dashboard/blogs/example/edit");
  await expect(page.locator('a[href="/login?next=%2Fdashboard%2Fblogs%2Fexample%2Fedit"]')).toBeVisible();
});

test("profile to private draft and back uses the owner API", async ({ page }) => {
  await expect(await page.request.post("/api/auth/login", {
    data: { email: "maker@vhouse.local", password: "VHouse-demo-2026" },
  })).toBeOK();
  await page.goto("/en/profile");
  await page.getByRole("link", { name: "My blogs" }).click({ timeout: 5000 });
  await page.getByRole("link", { name: "Write a blog", exact: true }).click();
  const title = `vhouse برای برنامه‌نویسان فارسی‌زبان ${Date.now()}`;
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page).toHaveURL(/\/en\/dashboard\/blogs\/[^/]+\/edit$/);
  await expect(page.getByLabel("Title", { exact: true })).toHaveValue(title);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByLabel("Summary", { exact: true }).fill("short");
  await page.getByLabel("Body", { exact: true }).fill("Preserve this text");
  await page.getByRole("button", { name: "Language", exact: true }).click();
  await page.getByRole("menuitemradio", { name: "فارسی" }).click();
  await expect(page).toHaveURL(/^https?:\/\/[^/]+\/dashboard\/blogs\/[^/]+\/edit$/);
  await expect(page.getByRole("textbox", { name: "متن", exact: true })).toHaveText("Preserve this text");
  await expect(page.getByRole("textbox", { name: "خلاصه", exact: true })).toHaveValue("short");
  page.once("dialog", dialog => dialog.dismiss());
  await page.getByRole("main").getByRole("link", { name: "بلاگ‌های من" }).click();
  await page.getByRole("textbox", { name: "خلاصه", exact: true }).fill("Long enough");
  await page.getByRole("button", { name: "ذخیرهٔ پیش‌نویس" }).click();
  await expect(page.getByText("پیش‌نویس ذخیره شد.")).toBeVisible();
  await page.getByRole("main").getByRole("link", { name: "بلاگ‌های من" }).click();
  await expect(page.getByText(title, { exact: true })).toHaveAttribute("dir", "rtl");
  await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/);
});

test("private queue recovers from errors and separates decisions from live blogs", async ({ page }) => {
  let state = "error";
  const row = { title: "A".repeat(160), updatedAt: "2026-10-01", revision: 2, summary: "Summary" };
  const rejected = { ...row, id: "revision", status: "rejected", decisionReason: "لطفاً مثال بزنید", liveSlug: "original" };
  await page.route("**/api/me/blogs", route => {
    if (state === "error") return route.fulfill({ status: 503 });
    return route.fulfill({ json: state === "empty" ? { items: [], articles: [] } : {
      items: [rejected, { ...row, id: "waiting", status: "pending" }, { ...row, id: "old", status: "approved" }],
      articles: [{ id: "published", title: "Original", slug: "original", published: true, updatedAt: row.updatedAt }],
    } });
  });
  await page.route("**/api/me/blogs/revision", route => route.fulfill({ json: { ...rejected, body: "Private source" } }));
  await page.goto("/en/dashboard/blogs");
  await expect(page.getByText("Could not load your writing.")).toBeVisible();
  state = "empty";
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("No blogs yet.")).toBeVisible();
  state = "loaded";
  await page.reload({ waitUntil: "domcontentloaded" });
  for (const label of ["Pending review", "Rejected", "Approved", "Published", rejected.decisionReason]) {
    await expect(page.getByText(label, { exact: true })).toBeVisible();
  }
  await expect(page.locator('a[href="/en/blog/original"]').first()).toBeVisible();
  await page.locator('a[href="/en/dashboard/blogs/revision/edit"]').click();
  await expect(page.getByText("Private source")).toBeVisible();
  await expect(page.getByText(rejected.decisionReason)).toBeVisible();
  await expect(page.getByRole("button", { name: "Save draft" })).toHaveCount(0);
  await page.route("**/api/me/blogs", route => {
    if (route.request().method() !== "POST") return route.fallback();
    const input = route.request().postDataJSON();
    expect(input.rejectedSubmissionId).toBe(rejected.id);
    return input.projectSlug === "" ? route.fulfill({ json: { id: "copy" } })
      : route.fulfill({ status: 400, json: { message: "Linked product not found." } });
  });
  await page.route("**/api/me/blogs/copy", route => route.fulfill({ json: { ...row, id: "copy", status: "draft", body: "Private source" } }));
  await page.getByRole("button", { name: "Start a revision" }).click();
  await page.getByRole("button", { name: "Continue without the project" }).click({ timeout: 5000 });
  await expect(page.getByRole("textbox", { name: "Body" })).toHaveText("Private source");
  await page.goto("/blog");
  await page.getByRole("main").getByRole("link", { name: "بلاگ‌های من" }).click();
  await expect(page.getByText("در انتظار بررسی", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
