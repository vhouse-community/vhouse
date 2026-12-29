import { readFileSync } from "node:fs";
import { register, verificationCode } from "./mailbox";
import { expect, test } from "@playwright/test";
import { resolve } from "node:path";

test("discover a launch and find its maker with command search", async ({ page }) => {
  const hydrationWarnings: string[] = [];
  page.on("console", (message) => {
    if (/hydrat.*didn't match/i.test(message.text())) hydrationWarnings.push(message.text());
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/en");
  await expect(page).toHaveTitle("Launch indie products and find beta testers | vhouse");
  await expect(page.getByRole("banner").getByRole("link", { name: "vhouse home" })).toHaveText("house");
  await expect(page.getByRole("contentinfo").getByRole("link", { name: "vhouse home" })).toHaveText("house");
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Build together.");
  await expect(page.getByRole("heading", { name: "Discover projects" })).toBeVisible();
  await expect(page.locator('article a[href="/en/projects/hamnevesht"]').first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect(hydrationWarnings).toEqual([]);
  await expect(page.getByRole("button", { name: "Design", exact: true })).toHaveCount(0);

  await page.keyboard.press("Control+k");
  const search = page.getByRole("dialog", { name: "Search vhouse" });
  await search.getByRole("searchbox").fill("علی رضایی");
  await search.getByRole("link", { name: "علی رضایی" }).click();
  await expect(page).toHaveURL(/\/builders\/ali-rezaei$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("علی رضایی");
  await expect(page).toHaveTitle("علی رضایی | vhouse");
  const missing = await page.request.get("/projects/missing-project", { headers: { "User-Agent": "Twitterbot" } });
  expect(missing.status()).toBe(404);

  await page.goto("/en/projects?q=Markdown");
  await expect(page.getByRole("heading", { name: "هم‌نوشت" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "کارگاه" })).toHaveCount(0);
  await page.getByRole("searchbox", { name: "Search projects" }).fill("no-such-project-001");
  await expect(page.getByRole("status")).toContainText("No projects");
});

test("register, publish, vote, measure visits and edit a project", async ({ page }) => {
  test.setTimeout(120_000);
  const handle = "maker-" + Date.now();
  const email = `${handle}@example.test`;
  await page.goto("/en/login?next=%2Fsubmit");
  await expect(page.getByRole("link", { name: /Continue with AI/ })).toHaveAttribute("href", "/en/mcp");
  await page.getByRole("button", { name: "Continue with email", exact: true }).click();
  await expect(page.getByText("Do you want to sign in or create a new account?")).toBeVisible();
  await page.getByRole("button", { name: "Sign up", exact: true }).click();
  await page.getByLabel("Name", { exact: true }).fill("سازنده آزمایشی");
  await page.getByLabel("Username").fill(handle);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("Example-password-2026");
  await page.getByRole("button", { name: "Sign up", exact: true }).click();

  const code = page.locator('input[autocomplete="one-time-code"]');
  await expect(code).toBeVisible();
  await code.fill(verificationCode(email));
  // Six digits submit themselves.
  await expect(page).toHaveURL(/\/submit$/);
  await page.getByLabel("Project name").fill("یادداشت آزمایشی");
  await page.getByLabel("Short description").fill("یک ابزار آزمایشی برای یادداشت تیم");
  await page.getByLabel("About the project").fill("این محصول آزمایشی برای بررسی فرم انتشار است.");
  await page.getByRole("combobox", { name: "Development stage" }).click();
  await page.getByRole("option", { name: "Beta", exact: true }).click();
  await page.getByLabel("Project link").fill("https://example.com/");
  await page.locator("summary", { hasText: "More details" }).click();
  const technologies = page.getByRole("combobox", { name: "Search technologies" });
  await technologies.fill("TypeScr");
  await technologies.press("ArrowDown");
  await expect(technologies).toHaveAttribute("aria-activedescendant", /.+/);
  await technologies.press("Enter");
  await technologies.fill("SQLite");
  await page.getByRole("option", { name: "SQLite", exact: true }).click();
  await technologies.fill("Local Toolkit");
  await technologies.press("Enter");
  await technologies.press("Escape");
  await expect(technologies).toHaveAttribute("aria-expanded", "false");
  await expect(technologies).toBeFocused();

  const addMonth = page.getByRole("button", { name: "Add month" });
  await addMonth.click();
  const october = page.getByRole("group", { name: "Estimate 1" });
  await october.getByLabel("Month", { exact: true }).fill("2026-10");
  await october.getByLabel("Estimated users").fill("320");
  await addMonth.click();
  const november = page.getByRole("group", { name: "Estimate 2" });
  await november.getByLabel("Month", { exact: true }).fill("2026-11");
  await november.getByLabel("Estimated users").fill("480");
  await november.getByLabel("Estimated revenue").fill("0");
  await november.getByRole("combobox", { name: "Currency" }).click();
  await page.getByRole("option", { name: "IRR", exact: true }).click();

  const uploads = page.getByLabel("Add images");
  await uploads.setInputFiles([
    resolve("apps/web/public/sections/projects-v2.webp"),
    resolve("apps/web/public/sections/resources-v2.webp"),
  ]);
  await expect(page.getByRole("button", { name: "Remove image 2" })).toBeVisible();
  await page.getByRole("combobox", { name: "Image 1 type" }).click();
  await page.getByRole("option", { name: "Web UI", exact: true }).click();
  await page.getByRole("combobox", { name: "Image 2 type" }).click();
  await page.getByRole("option", { name: "Cover artwork", exact: true }).click();
  await page.getByRole("button", { name: "Select image 2 as cover" }).click();

  const viewResponse = page.waitForResponse((response) => response.url().endsWith("/event") && response.status() === 204, { timeout: 45000 });
  await page.getByRole("button", { name: "Publish project" }).click();
  await expect(page.getByRole("heading", { name: "یادداشت آزمایشی", level: 1 })).toBeVisible({ timeout: 45000 });
  await viewResponse;
  const gallery = page.getByRole("region", { name: "Project images" });
  // The gallery leads with product UI, while the editor preserves the chosen cover.
  await expect(gallery.getByText("Web UI", { exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Technology stack" })).toContainText("Local Toolkit");
  const estimates = page.getByRole("region", { name: "Monthly estimates" });
  await expect(estimates.getByRole("definition").filter({ hasText: "0 IRR" })).toBeVisible();
  await expect(estimates.getByRole("definition").filter({ hasText: "480" })).toBeVisible();
  await estimates.getByText("Monthly history", { exact: true }).click();
  await expect(estimates.getByRole("row", { name: /Oct 2026/ })).toContainText("320");
  const picker = gallery.getByRole("group", { name: "Select an image" });
  const coverUrl = await picker.getByRole("button", { name: "Cover artwork" }).locator("img").evaluate((image: HTMLImageElement) => image.src);
  await expect(picker.getByRole("button")).toHaveCount(2);
  await picker.getByRole("button", { name: "Cover artwork" }).click();
  await expect(gallery.getByText("Cover artwork", { exact: true })).toBeVisible();
  const selectedImage = gallery.getByRole("img", { name: "Image 2 of یادداشت آزمایشی" });
  await expect(selectedImage).toBeVisible();
  await expect.poll(() => selectedImage.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBeGreaterThan(0);

  const vote = page.getByRole("button", { name: /Vote for/ }).first();
  await vote.click();
  await expect(vote).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(vote).toHaveAttribute("aria-pressed", "true");

  const projectPath = new URL(page.url()).pathname;
  await page.route("https://example.com/", (route) => route.fulfill({ body: "vhouse test destination" }));
  const clickResponse = page.waitForResponse((response) =>
    response.url().endsWith("/event") && response.request().postDataJSON().kind === "click");
  await page.getByRole("link", { name: "Visit project", exact: true }).click();
  expect((await clickResponse).status()).toBe(204);

  await page.goto("/en/dashboard");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const metrics = await (await page.request.get("/api/dashboard")).json();
  expect(metrics).toMatchObject([{ slug: projectPath.split("/").pop(), views: 1, clicks: 1, votes: 1 }]);
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.getByText("Daily stats", { exact: true }).click();
  const dailyStats = page.getByRole("table");
  await expect(dailyStats).toBeVisible();
  expect(await dailyStats.evaluate(table => table.clientWidth >= table.parentElement!.clientWidth - 1)).toBe(true);
  await page.setViewportSize({ width: 320, height: 780 });
  expect(await dailyStats.evaluate((table) => table.getBoundingClientRect().right)).toBeLessThanOrEqual(320);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.locator('a[href^="/en/submit?edit="]').click();
  await expect(page.getByRole("combobox", { name: "Image 1 type" })).toHaveText("Cover artwork");
  await page.getByLabel("Project name").fill("یادداشت تیمی آزمایشی");
  const latestEstimate = page.getByRole("group", { name: "Estimate 1" });
  await expect(latestEstimate.getByLabel("Month", { exact: true })).toHaveValue("2026-11");
  await latestEstimate.getByLabel("Estimated revenue").fill("150");
  await latestEstimate.getByRole("combobox", { name: "Currency" }).click();
  await page.getByRole("option", { name: "USD", exact: true }).click();
  await page.getByRole("combobox", { name: "Image 1 type" }).click();
  await page.getByRole("option", { name: "Tablet UI", exact: true }).click();
  await page.getByRole("button", { name: "Remove image 2" }).click();
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page).toHaveURL(new RegExp(`${projectPath}$`));
  await expect(page.getByRole("heading", { name: "یادداشت تیمی آزمایشی", level: 1 })).toBeVisible();
  await expect(gallery.getByRole("img")).toHaveJSProperty("src", coverUrl);
  await expect(gallery.getByText("Tablet UI", { exact: true })).toBeVisible();
  await expect(estimates.getByRole("definition").filter({ hasText: "150 USD" })).toBeVisible();
  await expect(picker).toHaveCount(0);

  await page.getByRole("navigation", { name: "Project sections" }).getByRole("link", { name: "Comments" }).click();
  await expect(page).toHaveURL(/#comments$/);
  const comments = page.getByRole("region", { name: "Comments", exact: true });
  await expect(comments.getByRole("status")).toHaveText("No comments yet.");
  await expect(comments.locator("header small")).toHaveCount(0);
  await comments.getByText("Leave a comment", { exact: true }).click();
  await comments.getByRole("textbox", { name: "Title", exact: true }).fill("بازخورد درباره پیش‌نمایش فارسی");
  await comments.getByRole("textbox", { name: "Your comment", exact: true }).fill("نمایش متن فارسی کنار کد خیلی واضح‌تر شده.");
  await comments.getByRole("button", { name: "Post comment" }).click();
  await expect(comments.getByRole("status").filter({ hasText: "Your comment is live." })).toBeVisible();
  await page.reload();
  await expect(comments.getByRole("heading", { name: "بازخورد درباره پیش‌نمایش فارسی" })).toBeVisible();
  await expect(comments.locator(":scope > header small")).toHaveText("1");

  await page.getByText("Add a build update", { exact: true }).click();
  const buildLog = page.locator("#build-log");
  await buildLog.getByLabel("Title").fill("اولین گزارش این پروژه");
  await buildLog.getByLabel("Body", { exact: true }).fill("نسخه آزمایشی حالا آماده بررسی و دریافت بازخورده.");
  await buildLog.getByRole("button", { name: "Post update" }).click();
  await expect(buildLog.getByRole("heading", { name: "اولین گزارش این پروژه" })).toBeVisible();
  await page.goto("/en/profile");
  await page.getByRole("link", { name: "View public profile" }).click();
  await expect(page).toHaveURL(new RegExp(`/builders/${handle}$`));
  await expect(page.getByRole("heading", { name: "یادداشت تیمی آزمایشی" })).toBeVisible();
  await expect(page.getByRole("link", { name: "اولین گزارش این پروژه" })).toHaveAttribute("href", /^\/en\/community\/posts\//);
});

test("sign in, post help and publish a project build update", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/en/login?next=%2Fhelp");
  await page.getByRole("button", { name: "Continue with email", exact: true }).click();
  await expect(page.getByText("Do you want to sign in or create a new account?")).toBeVisible();
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByLabel("Email").fill("maker@vhouse.local");
  await page.getByLabel("Password", { exact: true }).fill("VHouse-demo-2026");
  await page.locator("form").getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/community\?tab=help$/);
  await page.getByRole("link", { name: "برای تست خروجی پیکسل‌باز چند نفر می‌خوام", exact: true }).click();
  const linkedRequest = page.locator("#post-demo-help-pixelbaz");
  await expect(linkedRequest.getByRole("link", { name: "GitHub", exact: true })).toHaveAttribute("href", "https://github.com/piskelapp/piskel");
  await expect(linkedRequest.getByText("Open source", { exact: true })).toBeVisible();
  await expect(linkedRequest.getByRole("link", { name: "Image پیکسل‌باز" })).toHaveAttribute("href", "/en/projects/pixelbaz");
  await page.getByRole("main").getByRole("link", { name: "Help requests", exact: true }).click();
  await page.getByRole("button", { name: /Share something with the community/ }).click();
  await page.getByRole("combobox", { name: "Project", exact: true }).click();
  await page.getByRole("option", { name: "پیکسل‌باز", exact: true }).click();

  await page.getByLabel("Title").fill("برای آزمایش نسخه فارسی کمک می‌خوام");
  await page.getByLabel("What help do you need?").fill("لطفاً جست‌وجو و ورودی فارسی نسخه آزمایشی رو بررسی کن.");
  await page.getByRole("button", { name: "Post request" }).click();
  await page.getByRole("link", { name: "برای آزمایش نسخه فارسی کمک می‌خوام", exact: true }).click();
  const help = page.getByRole("article").filter({ has: page.getByRole("heading", { name: "برای آزمایش نسخه فارسی کمک می‌خوام" }) });
  await expect(help).toBeVisible();
  await expect(help.getByRole("link", { name: "GitHub", exact: true })).toBeVisible();
  await help.getByLabel("Your reply").fill("می‌تونم نسخه فارسی رو روی موبایل امتحان کنم.");
  await help.getByRole("button", { name: "Post reply" }).click();
  await expect(help.getByRole("heading", { name: /Replies .*1/ })).toBeVisible();
  await expect(help.getByText("می‌تونم نسخه فارسی رو روی موبایل امتحان کنم.")).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/en/community");
  await page.getByRole("button", { name: /Share something with the community/ }).click();
  await page.getByRole("button", { name: "Who are you, and what are you building?" }).click();
  await expect(page.getByLabel("Title")).toHaveValue("Hi, I'm new here");
  await page.getByRole("button", { name: "What feedback would help your idea?" }).click();
  await expect(page.getByLabel("Body", { exact: true })).toHaveValue(/Who is this for/);
  await expect(page.getByRole("combobox", { name: "Post type" })).toContainText("Request feedback");
  await page.getByRole("combobox", { name: "Post type" }).click();
  await page.getByRole("option", { name: "Share an idea", exact: true }).click();
  await page.getByRole("combobox", { name: "Related project (optional)", exact: true }).click();
  await page.getByRole("option", { name: "هم‌نوشت", exact: true }).click();
  await page.getByLabel("Title").fill("تجربه عرضه ابزار توسعه");
  await page.getByLabel("Body", { exact: true }).fill("برای نسخه آزمایشی از چه کانالی بازخورد گرفتین؟");
  await page.getByRole("button", { name: "Start a discussion" }).click();
  await page.getByRole("link", { name: "تجربه عرضه ابزار توسعه", exact: true }).click();
  await expect(page).toHaveURL(/\/community\/posts\//);
  await expect(page.getByRole("heading", { name: "تجربه عرضه ابزار توسعه", level: 1 })).toBeVisible();
  await expect(page.getByText("Share an idea", { exact: true })).toBeVisible();
  await expect(page.getByRole("group", { name: "Related project" }).getByRole("link", { name: "هم‌نوشت", exact: true })).toHaveAttribute("href", "/en/projects/hamnevesht");
  await page.getByLabel("Your reply").fill("از سازنده‌های جامعه برای تست نسخهٔ اول دعوت کن.");
  await page.getByRole("button", { name: "Post reply" }).click();
  await expect(page.getByText("از سازنده‌های جامعه برای تست نسخهٔ اول دعوت کن.")).toBeVisible();
  await page.reload();
  await expect(page.getByText("از سازنده‌های جامعه برای تست نسخهٔ اول دعوت کن.")).toBeVisible();
  await page.getByRole("link", { name: "Community discussions" }).click();

  await page.getByRole("button", { name: /Build updates/ }).click();
  await page.getByRole("button", { name: /Share something with the community/ }).click();
  await expect(page.getByRole("button", { name: "Build update", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("combobox", { name: "Project", exact: true }).click();
  await page.getByRole("option", { name: "هم‌نوشت", exact: true }).click();
  await page.getByLabel("Title").fill("جست‌وجوی یادداشت‌ها آماده شد");
  await page.getByLabel("Body", { exact: true }).fill("نسخه جدید جست‌وجو با متن فارسی و انگلیسی آماده آزمایشه.");
  await page.getByRole("button", { name: "Post update" }).click();
  await expect(page.getByRole("heading", { name: "جست‌وجوی یادداشت‌ها آماده شد" })).toBeVisible();
  await page.goto("/en/projects/hamnevesht");
  await expect(page.getByRole("heading", { name: "جست‌وجوی یادداشت‌ها آماده شد" })).toBeVisible();
});

test("long project text stays within a 320px viewport", async ({ page }) => {
  const name = "W".repeat(80);
  const tagline = "W".repeat(160);
  await page.setViewportSize({ width: 320, height: 800 });
  const handle = "layout-" + Date.now();
  await register(page.request, { name: "سازنده متن بلند", handle, email: `${handle}@example.test`, password: "Example-password-2026" });
  const launch = await page.request.post("/api/projects", {
    data: { name, tagline, description: "پروژه‌ای برای بررسی چیدمان متن طولانی", stage: "live", category: "dev", website: "https://example.com/", tags: [],
      images: [{ kind: "web", data: readFileSync("apps/web/public/sections/projects-v2.webp", "base64") }] },
  });
  expect(launch.status()).toBe(201);
  const { slug } = await launch.json();

  await page.goto("/en#launches");
  const newLaunches = page.getByRole("region", { name: "Just launched" });
  await expect(newLaunches.getByRole("heading", { name, exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await newLaunches.getByRole("link", { name: `View ${name}`, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/projects/${slug}$`));
  await expect(page.getByText(tagline, { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

  await page.goto("/en/dashboard");
  await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
