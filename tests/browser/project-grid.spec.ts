import { expect, test } from "@playwright/test";

test("mixed project cards align and paginate twelve at a time", async ({ page, context, baseURL }, testInfo) => {
  await context.addCookies([{ name: "vhouse-locale", value: "en", url: baseURL! }]);
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const portrait = { url: "/portrait.svg", kind: "mobile" };
  const web = { url: "/previews/ritm.webp", kind: "web" };
  const projects = Array.from({ length: 13 }, (_, index) => ({
    slug: `product-${index}`, name: index ? `Product ${index}` : "A very long project title that exceeds the width of the card",
    tagline: index ? "Short description" : "Long description with several sentences. ".repeat(5),
    stage: "live", category: "dev", art: "code", tags: ["React"], votes: index === 12 ? 4 : 3, voted: false,
    maker: { name: "Mina", handle: "mina" }, createdAt: new Date(2025, 1, 15 - index).toISOString(),
    images: [[portrait, web], [web], undefined, [{ url: web.url }]][index % 4],
    monthlyRevenue: index === 1 ? 300 : undefined,
  }));
  await page.route("**/api/projects", route => route.fulfill({ json: projects }));
  await page.route("**/portrait.svg", route => route.fulfill({
    contentType: "image/svg+xml",
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="360" height="800"><rect width="360" height="800" fill="#126779"/></svg>',
  }));
  await page.route("**/api/projects/product-0/vote", route => {
    const { voted } = route.request().postDataJSON();
    return route.fulfill({ json: { votes: voted ? 4 : 3, voted } });
  });
  await page.goto("/projects");
  const results = page.getByRole("group", { name: "Project results" });
  const cards = results.getByRole("article");
  await expect(cards).toHaveCount(12);
  await page.evaluate(() => document.fonts.ready);
  await expect(cards.first().getByRole("heading")).toHaveText("Product 12");
  const first = cards.filter({ has: page.getByRole("heading", { name: projects[0].name }) });
  const heading = first.getByRole("heading", { name: projects[0].name, exact: true });
  await expect(heading).toHaveCSS("text-overflow", "ellipsis");
  await expect(first.locator("p[dir=auto]")).toHaveCSS("-webkit-line-clamp", "2");
  await expect(first.locator("img[src$='portrait.svg']")).toHaveCSS("object-fit", "contain");
  const frames = results.locator("[data-card]");
  await expect(frames).toHaveCount(12);
  for (const frame of await frames.all()) {
    const box = (await frame.boundingBox())!;
    expect(Math.abs(box.height - box.width * 9 / 16)).toBeLessThan(1);
  }
  const heights = await frames.evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().height));
  expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(1);
  for (const selector of ["h2", "button[aria-pressed]", "p[dir=auto]", "[aria-label='Technologies used']", "div:last-child > a[href$='#comments']"]) {
    const tops = await results.locator(selector).evaluateAll(nodes => nodes.slice(0, 3).map(node => node.getBoundingClientRect().top));
    expect(tops).toHaveLength(3);
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(1);
  }
  await results.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("mixed-cards.png") });
  await first.getByRole("button", { name: "Next image" }).click();
  await expect(first.getByRole("status")).toHaveText("2 of 2");
  expect((await first.locator("[data-card]").boundingBox())!.height).toBe(heights[0]);
  const vote = first.getByRole("button", { name: /^Vote for / });
  await vote.click();
  await expect(vote).toHaveAttribute("aria-pressed", "true");
  await expect(cards.first().getByRole("heading")).toHaveText(projects[0].name);
  const next = page.getByRole("button", { name: "Next page" });
  expect((await next.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  await next.click();
  await expect(results).toBeFocused();
  await expect(cards).toHaveCount(1);
  await expect(cards.getByRole("heading")).toHaveText("Product 11");
  await expect(next).toBeDisabled();
  await page.screenshot({ path: testInfo.outputPath("page-two.png") });
  await page.getByRole("button", { name: "Previous page" }).click();
  await expect(cards).toHaveCount(12);
  await expect(vote).toHaveAttribute("aria-pressed", "true");
  await vote.click();
  await expect(vote).toHaveAttribute("aria-pressed", "false");
  await expect(cards.first().getByRole("heading")).toHaveText("Product 12");

  await context.addCookies([{ name: "vhouse-locale", value: "fa", url: baseURL! }]);
  await page.setViewportSize({ width: 320, height: 800 });
  await page.reload();
  const rtlNext = page.getByRole("button", { name: "بعدی", exact: true });
  await rtlNext.scrollIntoViewIfNeeded();
  expect((await rtlNext.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.screenshot({ path: testInfo.outputPath("pagination-fa.png") });
  await rtlNext.click();
  await expect(page.getByRole("article")).toHaveCount(1);
});
