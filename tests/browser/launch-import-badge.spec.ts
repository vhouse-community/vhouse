import { createServer } from "node:http";
import { expect, test } from "@playwright/test";

test("import fills only empty launch fields and the badge embeds on a separate origin", async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 320, height: 800 });
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  expect((await page.request.post("/api/auth/login", {
    data: { email: "maker@vhouse.local", password: "VHouse-demo-2026" },
  })).ok()).toBe(true);
  await page.goto("/en/submit");
  const imported = page.getByRole("region", { name: "Start from a website" });
  await page.getByLabel("Project name", { exact: true }).fill("My own title");
  await imported.getByLabel("Website to import").fill("http://127.0.0.1/");
  await imported.getByRole("button", { name: "Import project details" }).click();
  await expect(imported.getByRole("status")).toContainText("You can fill them in manually.");
  await expect(page.locator('input[name="website"]')).toHaveValue("http://127.0.0.1/");
  await page.locator('input[name="website"]').clear();

  // Supply an external HTML result deterministically for the UI test. The
  // separate API smoke check exercises actual outbound metadata retrieval.
  await page.route("**/api/projects/link-preview", (route) => route.fulfill({ json: {
    name: "Imported title", tagline: "A landing page summary", description: "An editable description from the website.",
    imageUrl: "https://example.com/image.png",
  } }));
  await imported.getByLabel("Website to import").fill("https://example.com/");
  await imported.getByRole("button", { name: "Import project details" }).click();
  await expect(imported.getByRole("link", { name: "Review suggested image" })).toHaveAttribute("href", "https://example.com/image.png");
  await expect(page.getByLabel("Short description")).toHaveValue("");
  await imported.getByRole("button", { name: "Fill empty fields" }).click();
  await expect(page.getByLabel("Short description")).toHaveValue("A landing page summary");
  await expect(page.getByLabel("Project name", { exact: true })).toHaveValue("My own title");

  await page.goto("/en/projects/daftar#embed-badge");
  const badge = page.getByRole("region", { name: "Embeddable badge" });
  const image = badge.getByRole("img", { name: "Launched on vhouse" });
  await expect(image).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await badge.getByRole("button", { name: "Copy embed code" }).click();
  await expect(badge.getByRole("status")).toHaveText("Embed code copied");
  const snippet = await page.evaluate(() => navigator.clipboard.readText());
  expect(snippet).toContain("utm_source=vhouse_badge");
  expect(snippet).toContain('alt="Launched on vhouse"');
  await badge.getByLabel("Embed format").selectOption("markdown");
  await expect(badge.getByLabel("Embed code")).toHaveValue(/\[!\[Launched on vhouse\]\(.+badge\.svg\)\]\(.+utm_source=vhouse_badge/);
  const badgeResponse = await page.request.get("/api/projects/daftar/badge.svg");
  expect(badgeResponse.headers()["content-type"]).toContain("image/svg+xml");
  expect(badgeResponse.headers()["cross-origin-resource-policy"]).toBe("cross-origin");
  expect((await page.request.get("/api/projects/absent-project/badge.svg")).status()).toBe(404);

  // Serve the snippet on a real second origin so Chromium can load it
  // with the normal cross-origin image policy.
  const fixture = createServer((_request, response) => {
    response.setHeader("Content-Type", "text/html");
    response.end(`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
      <style>body{background:white} @media(prefers-color-scheme:dark){body{background:#000}}</style>${snippet}`);
  });
  await new Promise<void>((resolve, reject) => {
    fixture.once("error", reject);
    fixture.listen(0, "127.0.0.1", resolve);
  });
  try {
    const address = fixture.address();
    if (!address || typeof address === "string") throw new Error("Missing browser fixture port.");
    await page.goto(`http://127.0.0.1:${address.port}/`);
    const external = page.getByRole("img", { name: "Launched on vhouse" });
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      await expect(external).toBeVisible();
      await expect.poll(() => external.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBe(172);
    }
    await external.click();
  } finally { fixture.close(); }
  await expect(page).toHaveURL(/\/en\/projects\/daftar\?utm_source=vhouse_badge/);
  await expect.poll(() => page.evaluate(() => (window as Window & { dataLayer?: ArrayLike<string>[] })
    .dataLayer?.some((entry) => entry[1] === "project_badge_arrival"))).toBe(true);
});
