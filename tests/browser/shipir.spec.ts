import { expect, test } from "@playwright/test";
import { resolve } from "node:path";

test("discover a launch and find its maker with command search", async ({ page }) => {
  const hydrationWarnings: string[] = [];
  page.on("console", (message) => {
    if (/hydrat.*didn't match/i.test(message.text())) hydrationWarnings.push(message.text());
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("تنهایی نه.");
  await expect(page.getByRole("heading", { name: "تازه‌های این هفته" })).toBeVisible();
  await expect(page.locator('a[href="/projects/hamnevesht"]').first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect(hydrationWarnings).toEqual([]);
  await page.getByRole("button", { name: "طراحی", exact: true }).click();
  await expect(page.locator('a[href="/projects/pixelbaz"]').first()).toBeVisible();
  await expect(page.locator('a[href="/projects/hamnevesht"]')).toHaveCount(0);

  await page.keyboard.press("Control+k");
  const search = page.getByRole("dialog");
  await search.getByRole("searchbox").fill("علی رضایی");
  await search.getByRole("link", { name: "علی رضایی" }).click();
  await expect(page).toHaveURL(/\/makers\/ali-rezaei$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("علی رضایی");
  await expect(page).toHaveTitle(/علی رضایی/);
  const missing = await page.request.get("/projects/missing-project", { headers: { "User-Agent": "Twitterbot" } });
  expect(missing.status()).toBe(404);

  await page.goto("/projects?q=Markdown");
  await expect(page.getByRole("heading", { name: "هم‌نوشت" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "کارگاه" })).toHaveCount(0);
  await page.getByRole("combobox", { name: "دسته‌بندی" }).click();
  await page.getByRole("option", { name: "طراحی", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("پروژه‌ای");
});

test("register, publish, vote, measure visits and edit a project", async ({ page }) => {
  await page.goto("/register?next=%2Fsubmit");
  await page.getByLabel("نام", { exact: true }).fill("سازنده آزمایشی");
  await page.getByLabel("نام کاربری").fill("browser-maker");
  await page.getByLabel("ایمیل").fill("browser-maker@example.test");
  await page.getByLabel("رمز عبور").fill("Example-password-2026");
  await page.getByRole("button", { name: "ثبت‌نام", exact: true }).click();

  await expect(page).toHaveURL(/\/submit$/);
  await page.getByLabel("نام محصول").fill("یادداشت آزمایشی");
  await page.getByLabel("معرفی کوتاه").fill("یک ابزار آزمایشی برای یادداشت تیم");
  await page.getByLabel("درباره محصول").fill("این محصول آزمایشی برای بررسی فرم انتشار شیپ‌آی‌آر است.");
  await page.getByLabel("دسته‌بندی").selectOption("dev");
  await page.getByLabel("مرحله توسعه").selectOption("beta");
  await page.getByLabel("لینک محصول").fill("https://example.com/");
  await page.getByLabel("فناوری‌ها").fill("TypeScript, SQLite");

  const uploads = page.getByLabel("افزودن تصاویر");
  await uploads.setInputFiles([
    resolve("apps/web/public/sections/projects.webp"),
    resolve("apps/web/public/sections/resources.webp"),
  ]);
  await expect(page.getByRole("button", { name: "حذف تصویر ۲" })).toBeVisible();
  await page.getByRole("button", { name: "انتخاب تصویر ۲ به عنوان کاور" }).click();

  const viewResponse = page.waitForResponse((response) => response.url().endsWith("/event") && response.status() === 204);
  await page.getByRole("button", { name: "انتشار محصول" }).click();
  await expect(page.getByRole("heading", { name: "یادداشت آزمایشی", level: 1 })).toBeVisible();
  await viewResponse;
  const gallery = page.getByRole("region", { name: "تصاویر پروژه" });
  const picker = gallery.getByRole("group", { name: "انتخاب تصویر" });
  const coverUrl = await picker.getByRole("button", { name: "تصویر ۱" }).locator("img").getAttribute("src");
  await expect(picker.getByRole("button")).toHaveCount(2);
  await picker.getByRole("button", { name: "تصویر ۲" }).click();
  const selectedImage = gallery.getByRole("img", { name: "تصویر ۲ از یادداشت آزمایشی" });
  await expect(selectedImage).toBeVisible();
  await expect.poll(() => selectedImage.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBeGreaterThan(0);

  const vote = page.getByRole("button", { name: /رأی به/ });
  await vote.click();
  await expect(vote).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(vote).toHaveAttribute("aria-pressed", "true");

  const projectPath = new URL(page.url()).pathname;
  await page.route("https://example.com/", (route) => route.fulfill({ body: "ShipIR test destination" }));
  const clickResponse = page.waitForResponse((response) =>
    response.url().endsWith("/event") && response.request().postDataJSON().kind === "click");
  await page.getByRole("link", { name: "دیدن محصول", exact: true }).click();
  expect((await clickResponse).status()).toBe(204);

  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const metrics = await (await page.request.get("/api/dashboard")).json();
  expect(metrics).toMatchObject([{ slug: projectPath.split("/").pop(), views: 1, clicks: 1, votes: 1 }]);
  await page.locator('a[href^="/submit?edit="]').click();
  await page.getByLabel("نام محصول").fill("یادداشت تیمی آزمایشی");
  await page.getByRole("button", { name: "حذف تصویر ۲" }).click();
  await page.getByRole("button", { name: "ذخیره تغییرات" }).click();
  await expect(page).toHaveURL(new RegExp(`${projectPath}$`));
  await expect(page.getByRole("heading", { name: "یادداشت تیمی آزمایشی", level: 1 })).toBeVisible();
  await expect(gallery.getByRole("img")).toHaveAttribute("src", coverUrl!);
  await expect(picker).toHaveCount(0);
  await page.getByText("گزارش پیشرفت اضافه کن", { exact: true }).click();
  const buildLog = page.locator("#build-log");
  await buildLog.getByLabel("عنوان").fill("اولین گزارش این پروژه");
  await buildLog.getByLabel("متن", { exact: true }).fill("نسخه آزمایشی حالا آماده بررسی و دریافت بازخورده.");
  await buildLog.getByRole("button", { name: "ثبت پیشرفت" }).click();
  await expect(buildLog.getByRole("heading", { name: "اولین گزارش این پروژه" })).toBeVisible();
  await page.goto("/profile");
  await page.getByRole("link", { name: /سازنده آزمایشی/ }).click();
  await expect(page).toHaveURL(/\/makers\/browser-maker$/);
  await expect(page.getByRole("heading", { name: "یادداشت تیمی آزمایشی" })).toBeVisible();
  await expect(page.getByRole("link", { name: "اولین گزارش این پروژه" })).toHaveAttribute("href", /^\/community\/posts\//);
});

test("sign in, post help and publish a project build update", async ({ page }) => {
  await page.goto("/login?next=%2Fhelp");
  await page.getByLabel("ایمیل").fill("maker@shipir.local");
  await page.getByLabel("رمز عبور").fill("ShipIR-demo-2026");
  await page.locator("form").getByRole("button", { name: "ورود" }).click();
  await expect(page).toHaveURL(/\/help$/);
  const linkedRequest = page.locator("#post-demo-help-pixelbaz");
  await expect(linkedRequest.getByRole("link", { name: "GitHub", exact: true })).toHaveAttribute("href", "https://github.com/piskelapp/piskel");
  await expect(linkedRequest.getByText("متن‌باز", { exact: true })).toBeVisible();
  await expect(linkedRequest.getByRole("link", { name: "تصویر پیکسل‌باز" })).toHaveAttribute("href", "/projects/pixelbaz");
  await page.getByRole("combobox", { name: "پروژه", exact: true }).selectOption("pixelbaz");

  await page.getByLabel("عنوان").fill("برای آزمایش نسخه فارسی کمک می‌خوام");
  await page.getByLabel("چه کمکی لازم داری؟").fill("لطفاً جست‌وجو و ورودی فارسی نسخه آزمایشی رو بررسی کن.");
  await page.getByRole("button", { name: "ثبت درخواست" }).click();
  const help = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "برای آزمایش نسخه فارسی کمک می‌خوام" }) });
  await expect(help).toBeVisible();
  await expect(help.getByRole("link", { name: "GitHub", exact: true })).toBeVisible();
  await help.locator("summary").click();
  await help.getByLabel("پاسخت").fill("می‌تونم نسخه فارسی رو روی موبایل امتحان کنم.");
  await help.getByRole("button", { name: "ارسال پاسخ" }).click();
  await expect(help.getByRole("status").filter({ hasText: "پاسخت منتشر شد." })).toBeVisible();
  await expect(help.getByText("می‌تونم نسخه فارسی رو روی موبایل امتحان کنم.")).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/community");
  await page.getByRole("button", { name: "کی هستی و چی می‌سازی؟" }).click();
  await expect(page.getByLabel("عنوان")).toHaveValue("سلام، من تازه عضو شدم");
  await page.getByRole("button", { name: "برای ایده‌ات چه بازخوردی می‌خوای؟" }).click();
  await expect(page.getByLabel("متن", { exact: true })).toHaveValue(/ایده‌ام برای چه کسی/);
  await page.getByLabel("عنوان").fill("تجربه عرضه ابزار توسعه");
  await page.getByLabel("متن", { exact: true }).fill("برای نسخه آزمایشی از چه کانالی بازخورد گرفتین؟");
  await page.getByRole("button", { name: "شروع گفتگو" }).click();
  await page.getByRole("link", { name: "تجربه عرضه ابزار توسعه", exact: true }).click();
  await expect(page).toHaveURL(/\/community\/posts\//);
  await expect(page.getByRole("heading", { name: "تجربه عرضه ابزار توسعه", level: 1 })).toBeVisible();
  await page.getByLabel("پاسخت").fill("از سازنده‌های جامعه برای تست نسخهٔ اول دعوت کن.");
  await page.getByRole("button", { name: "ارسال پاسخ" }).click();
  await expect(page.getByText("از سازنده‌های جامعه برای تست نسخهٔ اول دعوت کن.")).toBeVisible();
  await page.reload();
  await expect(page.getByText("از سازنده‌های جامعه برای تست نسخهٔ اول دعوت کن.")).toBeVisible();
  await page.getByRole("link", { name: "گفتگوهای جامعه" }).click();

  await page.getByRole("link", { name: "گزارش پیشرفت" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "از ایده تا انتشار" })).toBeVisible();
  await page.getByRole("combobox", { name: "پروژه" }).selectOption("hamnevesht");
  await page.getByLabel("عنوان").fill("جست‌وجوی یادداشت‌ها آماده شد");
  await page.getByLabel("متن", { exact: true }).fill("نسخه جدید جست‌وجو با متن فارسی و انگلیسی آماده آزمایشه.");
  await page.getByRole("button", { name: "ثبت پیشرفت" }).click();
  await expect(page.getByRole("heading", { name: "جست‌وجوی یادداشت‌ها آماده شد" })).toBeVisible();
  await page.goto("/projects/hamnevesht");
  await expect(page.getByRole("heading", { name: "جست‌وجوی یادداشت‌ها آماده شد" })).toBeVisible();
  await page.getByText("بازخورد بنویس", { exact: true }).click();
  const feedback = page.locator("#feedback");
  await feedback.getByLabel("عنوان").fill("بازخورد درباره پیش‌نمایش فارسی");
  await feedback.getByLabel("متن", { exact: true }).fill("نمایش متن فارسی کنار کد خیلی واضح‌تر شده.");
  await feedback.getByRole("button", { name: "ثبت بازخورد" }).click();
  await expect(feedback.getByRole("status").filter({ hasText: "بازخوردت منتشر شد." })).toBeVisible();
  await page.reload();
  await expect(feedback.getByRole("heading", { name: "بازخورد درباره پیش‌نمایش فارسی" })).toBeVisible();
});

test("long project text stays within a 320px viewport", async ({ page }) => {
  const name = "W".repeat(80);
  const tagline = "W".repeat(160);
  await page.setViewportSize({ width: 320, height: 800 });
  const account = await page.request.post("/api/auth/register", {
    data: { name: "سازنده متن بلند", handle: "layout-maker", email: "layout-maker@example.test", password: "Example-password-2026" },
  });
  expect(account.status()).toBe(201);
  const launch = await page.request.post("/api/projects", {
    data: { name, tagline, description: "پروژه‌ای برای بررسی چیدمان متن طولانی", stage: "live", category: "dev", website: "https://example.com/", tags: [] },
  });
  expect(launch.status()).toBe(201);
  const { slug } = await launch.json();

  await page.goto("/");
  await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByRole("link", { name: `دیدن ${name}`, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${slug}$`));
  await expect(page.getByText(tagline, { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
