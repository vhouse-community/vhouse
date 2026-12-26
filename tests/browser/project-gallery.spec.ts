import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const svg = (width: number, height: number, fill: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="${fill}"/></svg>`;

test.use({ hasTouch: true });

test("project cards lead with the web and mobile UI, keep the icon by the name, and open images full size", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const signedIn = await page.request.post("/api/auth/login", {
    data: { email: "maker@vhouse.local", password: "VHouse-demo-2026" },
  });
  expect(signedIn.status()).toBe(200);
  const data = readFileSync(resolve("apps/web/public/previews/ritm.webp")).toString("base64");
  const published = await page.request.post("/api/projects", {
    data: {
      name: "Portrait Gallery",
      tagline: "A project with web and mobile screenshots",
      description: "Mobile and desktop screenshots in the same gallery, plus an app icon.",
      stage: "live",
      website: "https://example.test/",
      tags: [],
      images: [{ data, kind: "icon" }, { data, kind: "mobile" }, { data, kind: "web" }],
    },
  });
  expect(published.status()).toBe(201);
  const project = await published.json() as { slug: string; name: string; images: { id: string; url: string; kind: string }[] };
  const image = (kind: string) => project.images.find((item) => item.kind === kind)!;
  await page.route(/\/api\/projects(\?|$)/, (route) => route.fulfill({ json: [project] }));
  await page.route(`**${image("mobile").url}`, (route) => route.fulfill({ contentType: "image/svg+xml", body: svg(420, 850, "orange") }));
  await page.route(`**${image("web").url}`, (route) => route.fulfill({ contentType: "image/svg+xml", body: svg(1440, 900, "teal") }));
  await page.route(`**${image("icon").url}`, (route) => route.fulfill({ contentType: "image/svg+xml", body: svg(512, 512, "purple") }));

  await page.goto("/en/projects");
  const card = page.getByRole("article").filter({ hasText: project.name });
  const cover = card.getByRole("link", { name: project.name }).first();
  await expect(cover.locator(`[data-active] img[src$="${image("web").id}"]`)).toBeVisible();
  await expect(cover.locator(`[data-active] img[src$="${image("mobile").id}"]`)).toBeVisible();
  await expect(cover.locator(`[data-active] img[src$="${image("icon").id}"]`)).toHaveCount(0);
  await expect(card.locator(`img[src$="${image("icon").id}"]`)).toHaveCount(1);

  await card.getByRole("heading", { name: project.name }).click();
  await expect(page).toHaveURL(`/en/projects/${project.slug}`);
  await expect(page.getByRole("navigation", { name: "Bottom navigation" })).toHaveCount(0);
  const gallery = page.getByRole("region", { name: "Project images" });
  await expect(gallery.getByRole("status")).toHaveText("1 of 3");
  await expect(gallery.locator(`img[src$="${image("icon").id}"]`)).toHaveCount(0);
  for (const name of ["Previous image", "Next image"]) {
    const arrow = gallery.getByRole("button", { name });
    await expect(arrow).toBeVisible();
    expect((await arrow.boundingBox())!.width).toBeGreaterThanOrEqual(44);
    await expect(arrow).toHaveCSS("opacity", "1");
  }
  const thumbnails = gallery.getByRole("group", { name: "Select an image" });
  await expect(thumbnails.getByRole("button")).toHaveCount(3);
  await expect(thumbnails.getByRole("button").first()).toHaveAccessibleName("Website and mobile app");

  const zoom = gallery.getByRole("button", { name: "View Website and mobile app full size" });
  await zoom.click();
  const viewer = page.getByRole("dialog", { name: "Image viewer" });
  await expect(viewer.getByText("Web UI", { exact: true })).toBeVisible();
  await expect(viewer.getByText("2 of 2")).toBeVisible();
  await viewer.press("Escape");
  await expect(viewer).toBeHidden();
  await expect(zoom).toBeFocused();

  await page.setViewportSize({ width: 1280, height: 900 });
  await thumbnails.getByRole("button").nth(2).click();
  await expect(gallery.getByRole("status")).toHaveText("3 of 3");
  await expect(thumbnails.getByRole("button").nth(2)).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("meter", { name: "Project level progress" })).toBeVisible();

  await page.route(`**/api/projects/${project.slug}/vote`, (route) => route.fulfill({ json: { votes: 10, voted: true } }));
  await page.getByRole("button", { name: /Vote for Portrait Gallery/ }).first().click();
  const level = page.getByRole("region", { name: "Project level", exact: true });
  await expect(level).toHaveText(/Growing/);
  await expect(level.getByText("40 votes to level 3")).toBeVisible();
});
