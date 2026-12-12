import { expect, test } from "@playwright/test";

test("project card preserves a failed vote, retries and removes the vote", async ({ page, context, baseURL }, testInfo) => {
  await context.addCookies([{ name: "vhouse-locale", value: "en", url: baseURL! }]);
  const account = await page.request.post("/api/auth/login", {
    data: { email: "maker@shipir.local", password: "ShipIR-demo-2026" },
  });
  expect(account.status()).toBe(200);
  await page.addInitScript(() => {
    if (!localStorage.getItem("vhouse:theme")) localStorage.setItem("vhouse:theme", "light");
  });
  await page.goto("/projects");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  const cards = page.locator("article[data-level]");
  const title = await cards.first().getByRole("heading").innerText();
  let card = cards.filter({ has: page.getByRole("heading", { name: title, exact: true }) });
  await expect(card).toBeVisible();
  const stages = await page.locator("article[data-stage]").evaluateAll(cards => cards.map(card => ({
    level: card.getAttribute("data-level"),
    stage: card.getAttribute("data-stage"),
    rule: getComputedStyle(card.lastElementChild!).borderBlockStartColor,
  })));
  expect(stages.some(a => stages.some(b =>
    a.level === b.level && a.stage !== b.stage && a.rule !== b.rule
  ))).toBe(true);
  const vote = card.getByRole("button", { name: /^Vote for / });
  await expect(vote).toHaveAttribute("aria-pressed", "false");
  await expect(vote.locator(".lucide-chevron-up")).toBeVisible();
  const count = await vote.innerText();
  const release = Promise.withResolvers<void>();
  await page.route("**/api/projects/*/vote", async route => {
    await release.promise;
    await route.fulfill({ status: 503, json: {} });
  }, { times: 1 });
  await vote.press("Space");
  await expect(vote).toBeDisabled();
  await expect(vote).toHaveAttribute("aria-busy", "true");
  await expect(vote).toBeFocused();
  release.resolve();
  await expect(card.getByRole("alert")).toContainText("Try again");
  await expect(vote).toHaveText(count);
  await expect(vote).toHaveAttribute("aria-pressed", "false");

  await expect(vote).toBeFocused();
  await vote.press("Enter");
  await expect(vote).toHaveAttribute("aria-pressed", "true");
  await expect(vote.locator(".lucide-check")).toBeVisible();
  await expect(vote).toHaveCSS("background-color", "rgb(213, 250, 98)");
  await expect(vote).toHaveText((Number(count.replaceAll(",", "")) + 1).toLocaleString("en-US"));
  await expect(card.getByRole("alert")).toHaveCount(0);
  await card.screenshot({ path: testInfo.outputPath("desktop-en.png"), animations: "disabled" });
  await vote.click();
  await expect(vote).toHaveAttribute("aria-pressed", "false");
  await expect(vote).toHaveText(count);

  await context.addCookies([{ name: "vhouse-locale", value: "fa", url: baseURL! }]);
  await page.setViewportSize({ width: 320, height: 800 });
  await page.evaluate(() => localStorage.setItem("vhouse:theme", "dark"));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("**/api/projects", route => route.fulfill({ json: [{
    name: "Rang", slug: "building", tagline: "A shared workspace", stage: "building", category: "dev",
    website: "https://example.com", maker: { name: "Mina", handle: "mina" }, votes: 3, voted: false,
    tags: ["React", "TypeScript", "Node.js", "Python", "Go"], createdAt: "2026-10-01T12:00:00Z",
    images: [{ url: "/demo/studio.webp", kind: "web" }, { url: "/demo/workspace.webp", kind: "web" }],
  }] }));
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  card = cards.filter({ has: page.getByRole("heading", { name: "Rang" }) });
  const mobileVote = card.locator("button[aria-pressed][aria-busy]");
  await expect(mobileVote).toHaveAttribute("aria-pressed", "false");
  await expect(mobileVote.locator(".lucide-chevron-up")).toHaveCSS("scale", "none");
  await expect(card.locator("a[target=_blank] svg")).toHaveCSS("scale", "-1 1");
  const heading = card.getByRole("heading").first();
  await expect(card.locator('a[href="/projects/building#technologies"]')).toContainText("+۳");
  for (const arrow of ["left", "right"]) {
    await expect(card.locator(`button .lucide-arrow-${arrow}`)).toHaveCSS("scale", "-1 1");
  }
  await expect(heading).toHaveCSS("direction", "ltr");
  await expect(heading).toHaveCSS("text-align", "right");
  expect((await mobileVote.boundingBox())!.x).toBeLessThan((await heading.boundingBox())!.x);
  await mobileVote.hover();
  await page.mouse.down();
  await expect(mobileVote).toHaveCSS("scale", "none");
  await page.mouse.move(0, 0);
  await page.mouse.up();
  const target = await mobileVote.boundingBox();
  expect(target!.width).toBeGreaterThanOrEqual(44);
  expect(target!.height).toBeGreaterThanOrEqual(44);
  expect(await card.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(1);
  await card.screenshot({ path: testInfo.outputPath("mobile-fa.png"), animations: "disabled" });
});
