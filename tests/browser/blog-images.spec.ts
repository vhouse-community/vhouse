import { expect, test } from "@playwright/test";

const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWNoUHAAAAIEAOHwwlK7AAAAAElFTkSuQmCC", "base64");

test("uploaded blog images save with the draft and reopen from vhouse storage", async ({ page }) => {
  const login = await page.request.post("/api/auth/login", {
    data: { email: "maker@vhouse.local", password: "VHouse-demo-2026" },
  });
  expect(login).toBeOK();
  const upload = await page.request.post("/api/me/blog-images", { data: { data: png.toString("base64") } });
  const uploadBody: unknown = await upload.json();
  expect(upload.status(), JSON.stringify(uploadBody)).toBe(201);
  const uploaded = uploadBody as { url: string };

  await page.goto("/en/dashboard/blogs/new");
  await page.getByLabel("Title", { exact: true }).fill("Image persistence");
  await page.getByLabel("Summary", { exact: true }).fill("A draft with a local image");
  const editor = page.locator(".ProseMirror");
  await expect(editor).toBeVisible();
  await page.getByLabel("Import Markdown file").setInputFiles({
    name: "image.md", mimeType: "text/markdown",
    buffer: Buffer.from(`Image storage survives a draft save.\n\n![Local image](${uploaded.url})`),
  });
  const image = page.locator(".milkdown-image-block img, .milkdown-image-inline img");
  await expect(image).toBeVisible();
  const imagePath = await image.getAttribute("src");
  expect(imagePath).toMatch(/^\/api\/blog-images\/[A-Za-z0-9_-]{8,64}$/);

  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page).toHaveURL(/\/dashboard\/blogs\/[^/]+\/edit$/);
  await page.setViewportSize({ width: 320, height: 720 });
  await page.reload();
  await expect(image).toBeVisible();
  await expect(image).toHaveAttribute("src", imagePath!);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});
