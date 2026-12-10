import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

test("project galleries preserve portrait covers and support RTL touch and keyboard navigation", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: "vhouse-locale", value: "fa", url: baseURL! }]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const signedIn = await page.request.post("/api/auth/login", {
    data: { email: "maker@shipir.local", password: "ShipIR-demo-2026" },
  });
  expect(signedIn.status()).toBe(200);
  const data = readFileSync(resolve("apps/web/public/previews/ritm.webp")).toString("base64");
  const published = await page.request.post("/api/projects", {
    data: {
      name: "Portrait Gallery",
      tagline: "A project with two screenshots",
      description: "Portrait and desktop screenshots in the same gallery.",
      stage: "live",
      website: "https://example.test/",
      tags: [],
      images: [{ data, kind: "mobile" }, { data, kind: "web" }],
    },
  });
  expect(published.status()).toBe(201);
  const project = await published.json() as { slug: string; name: string; images: { id: string; url: string }[] };
  const [portraitImage, unavailableImage] = project.images;
  await page.route("**/api/projects", (route) => route.fulfill({ json: [project] }));
  await page.route(`**${portraitImage.url}`, (route) => route.fulfill({
    contentType: "image/svg+xml",
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="420" height="850"><rect width="420" height="850" fill="orange"/></svg>',
  }));
  await page.route(`**${unavailableImage.url}`, (route) => route.fulfill({ status: 404 }));

  await page.goto("/projects");
  const card = page.getByRole("region", { name: "تصاویر Portrait Gallery" });
  const cover = card.getByRole("link", { name: project.name });
  const portrait = cover.locator(`img[src$="${portraitImage.id}"]`);
  await expect(portrait).toHaveCSS("object-fit", "contain");
  await expect.poll(() => portrait.evaluate((image: HTMLImageElement) => image.naturalHeight)).toBe(850);
  await expect(card.getByRole("status")).toHaveText("۱ از ۲");
  await cover.focus();
  await cover.press("ArrowLeft");
  await expect(card.getByRole("status")).toHaveText("۲ از ۲");
  await expect(cover).toBeFocused();
  await expect(cover.getByText("تصویر در دسترس نیست")).toBeVisible();

  await card.getByRole("button", { name: "تصویر قبلی" }).click();
  await expect(card.getByRole("status")).toHaveText("۱ از ۲");
  await cover.scrollIntoViewIfNeeded();
  const box = (await cover.boundingBox())!;
  const cdp = await context.newCDPSession(page);
  const y = box.y + box.height / 2;
  const start = box.x + box.width * .15;
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: start, y }] });
  for (const fraction of [.3, .5, .7, .85]) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: box.x + box.width * fraction, y }] });
  }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(card.getByRole("status")).toHaveText("۲ از ۲");
  await expect(page).toHaveURL("/projects");

  await context.addCookies([{ name: "vhouse-locale", value: "en", url: baseURL! }]);
  await page.goto(`/projects/${project.slug}`);
  const gallery = page.getByRole("region", { name: "Project images" });
  await expect(gallery).toHaveAttribute("data-portrait", "true");
  await expect(gallery.getByRole("img", { name: "Image 1 of Portrait Gallery" })).toHaveCSS("object-fit", "contain");
  await gallery.getByRole("button", { name: "View full image" }).click();
  const fullImage = page.getByRole("dialog", { name: "View full image" });
  await expect(fullImage.getByRole("img", { name: "Image 1 of Portrait Gallery" })).toBeVisible();
  await fullImage.press("Escape");
  await expect(fullImage).toBeHidden();
  await expect(gallery.getByRole("button", { name: "View full image" })).toBeFocused();
  await page.setViewportSize({ width: 1280, height: 900 });
  const thumbnails = gallery.getByRole("group", { name: "Select an image" });
  await thumbnails.getByRole("button", { name: "Image 2" }).click();
  await expect(gallery.getByRole("status")).toHaveText("2 of 2");
  await expect(thumbnails.getByRole("button", { name: "Image 2" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("meter", { name: "Project level progress" })).toBeVisible();

  await page.route(`**/api/projects/${project.slug}/vote`, (route) => route.fulfill({ json: { votes: 10, voted: true } }));
  await page.getByRole("button", { name: /Vote for Portrait Gallery/ }).click();
  const level = page.getByRole("region", { name: "Project level", exact: true });
  await expect(level).toHaveText(/Growing/);
  await expect(level.getByText("40 votes to level 3")).toBeVisible();
});
