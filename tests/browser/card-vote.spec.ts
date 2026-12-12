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
  const card = page.locator("article[data-level]").first();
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
  await expect(vote).toHaveText((Number(count.replaceAll(",", "")) + 1).toLocaleString("en-US"));
  await expect(card.getByRole("alert")).toHaveCount(0);
  await card.screenshot({ path: testInfo.outputPath("desktop-en.png"), animations: "disabled" });
  await vote.click();
  await expect(vote).toHaveAttribute("aria-pressed", "false");
  await expect(vote).toHaveText(count);

  await context.addCookies([{ name: "vhouse-locale", value: "fa", url: baseURL! }]);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.evaluate(() => localStorage.setItem("vhouse:theme", "dark"));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  const mobileVote = card.locator("button[aria-pressed][aria-busy]");
  await expect(mobileVote).toHaveAttribute("aria-pressed", "false");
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
