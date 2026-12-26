import { expect, test } from "@playwright/test";

test("mixed project cards align and paginate twelve at a time", async ({ page }, testInfo) => {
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
  await page.route(/\/api\/projects(\?|$)/, route => route.fulfill({ json: projects }));
  await page.route("**/portrait.svg", route => route.fulfill({
    contentType: "image/svg+xml",
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="360" height="800"><rect width="360" height="800" fill="#126779"/></svg>',
  }));
  await page.route("**/api/projects/product-0/vote", route => {
    const { voted } = route.request().postDataJSON();
    return route.fulfill({ json: { votes: voted ? 4 : 3, voted } });
  });
  await page.goto("/en/projects");
  const results = page.getByRole("group", { name: "Project results" });
  const cards = results.getByRole("article");
  await expect(cards).toHaveCount(12);
  await page.evaluate(() => document.fonts.ready);
  await expect(cards.first().getByRole("heading")).toHaveText("Product 12");
  const first = cards.filter({ has: page.getByRole("heading", { name: projects[0].name }) });
  const heading = first.getByRole("heading", { name: projects[0].name, exact: true });
  await expect(heading).toHaveCSS("text-overflow", "ellipsis");
  await expect(first.locator("p[dir=auto]")).toHaveCSS("-webkit-line-clamp", "2");
  await expect(first.locator("[data-active] img[src$='portrait.svg']")).toBeVisible();
  await expect(first.locator("[data-card] [data-active] img[src$='ritm.webp']")).toBeVisible();
  const frames = results.locator("[data-card]");
  await expect(frames).toHaveCount(12);
  for (const frame of await frames.all()) {
    const box = (await frame.boundingBox())!;
    expect(Math.abs(box.height - box.width * 10 / 16)).toBeLessThan(1);
  }
  const columns = await results.evaluate(node => getComputedStyle(node).gridTemplateColumns.split(" ").length);
  expect(columns).toBe(4);
  const arrows = first.locator("[data-card] button");
  await expect(arrows).toHaveCount(2);
  for (const arrow of await arrows.all()) await expect(arrow).toHaveCSS("opacity", "1");
  await arrows.last().press("Enter");
  await expect(first.locator("[data-card]").getByRole("status")).toHaveText("2 of 3");
  await arrows.first().press("Space");
  await expect(first.locator("[data-card]").getByRole("status")).toHaveText("1 of 3");
  const heights = await frames.evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().height));
  expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(1);
  for (const selector of ["h2", "button[aria-pressed][aria-busy]", "p[dir=auto]", "[aria-label='Technologies used']", "div:last-child > a[href$='#comments']"]) {
    const tops = await results.locator(selector).evaluateAll(nodes => nodes.slice(0, 4).map(node => node.getBoundingClientRect().top));
    expect(tops).toHaveLength(4);
    expect(Math.max(...tops) - Math.min(...tops)).toBeLessThan(1);
  }
  await results.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath("mixed-cards.png") });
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

  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/projects");
  const rtlNext = page.getByRole("button", { name: "بعدی", exact: true });
  await rtlNext.scrollIntoViewIfNeeded();
  expect((await rtlNext.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.screenshot({ path: testInfo.outputPath("pagination-fa.png") });
  await rtlNext.click();
  await expect(page.getByRole("article")).toHaveCount(1);
  await page.goto("/en/projects");
  await page.addStyleTag({ content: "html { font-size: 200% !important; }" });
  await expect(cards).toHaveCount(12);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
});
