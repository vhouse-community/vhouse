import { expect, test } from "@playwright/test";

test("cup follows remote ranks, keeps focus and locks at the server deadline", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  let overtaken = false;
  let closed = false;
  const entry = (slug: string, votes: number) => ({
    slug, name: slug, tagline: "یک پروژه برای آزمایش", maker: { handle: slug, name: slug },
    votes, voted: false, canVote: true, mine: false, imageUrl: null,
  });
  await page.route("**/api/vibe", route => route.fulfill({ json: {
    startsAt: "2026-12-25T20:30:00Z", endsAt: "2027-01-01T20:30:00Z",
    now: closed ? "2027-01-01T20:30:00Z" : "2026-12-27T20:30:00Z",
    signedIn: false, choices: [], entries: overtaken
      ? [entry("blue", 3), entry("green", 2)] : [entry("green", 2), entry("blue", 1)],
  } }));
  await page.goto("/en/vibe?pick=blue");
  const first = page.locator("li[id^=cup-]").first();
  await expect(first).toHaveId("cup-green");
  const vote = page.locator("#cup-blue button[aria-label^='Vote']");
  await vote.focus();
  overtaken = true;
  await expect(first).toHaveId("cup-blue", { timeout: 12_000 });
  await expect(vote).toBeFocused();
  await expect(vote).toHaveText("3");
  closed = true;
  await expect(vote).toHaveAttribute("aria-disabled", "true", { timeout: 12_000 });
  await expect(page.getByText("Enter a project")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test("Persian cup explains existing entries and uses the Persian calendar", async ({ page, baseURL }) => {
  await page.context().addCookies([{ name: "vhouse-locale", value: "fa", url: baseURL! }]);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/vibe");
  await expect(page.getByRole("heading", { name: "جام وایب‌کد" })).toBeVisible();
  await expect(page.locator("main time").first()).toContainText(/۱۴[۰-۹]+/);
  await page.getByText("شرایط شرکت و رأی‌دادن").click();
  await expect(page.getByText(/پروژه‌های قبلی خودکار/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test("home banner counts down on the server clock and links to the Persian cup", async ({ page, baseURL }) => {
  await page.context().addCookies([{ name: "vhouse-locale", value: "fa", url: baseURL! }]);
  await page.setViewportSize({ width: 320, height: 760 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.route("**/api/vibe/schedule", route => route.fulfill({ json: {
    startsAt: "2026-12-25T20:30:00Z", endsAt: "2027-01-01T20:30:00Z", now: "2026-12-28T19:00:00Z",
  } }));
  await page.goto("/");
  const banner = page.locator("a[data-vibe-banner]");
  await expect(banner).toContainText("۲۰ دلار");
  await expect(banner).toContainText("روز");
  const initial = await banner.innerText();
  await expect.poll(() => banner.innerText()).not.toBe(initial);
  expect(await banner.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await banner.press("Enter");
  await expect(page).toHaveURL(/\/vibe$/);
  await expect(page.getByRole("heading", { name: "جام وایب‌کد" })).toBeVisible();
});

test("home removes the cup banner at the deadline", async ({ page }) => {
  await page.route("**/api/vibe/schedule", route => route.fulfill({ json: {
    startsAt: "2026-12-25T20:30:00Z", endsAt: "2027-01-01T20:30:00Z", now: "2027-01-01T20:29:55Z",
  } }));
  await page.goto("/en", { waitUntil: "domcontentloaded" });
  const banner = page.locator("a[data-vibe-banner]");
  await expect(banner).toHaveAttribute("href", "/en/vibe");
  await expect(banner).toContainText("$20");
  await expect(banner).toHaveCount(0, { timeout: 10000 });
});

test("owner can cancel, replace and withdraw a cup entry in Persian", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const choices = [{ slug: "first", name: "دفتر" }, { slug: "next", name: "مدار" }];
  const changes: unknown[] = [];
  let current = 0;
  await page.route(/\/api\/vibe(?:\/entries\/change)?$/, async route => {
    if (route.request().method() === "POST") {
      changes.push(route.request().postDataJSON());
      current++;
    }
    await route.fulfill({ json: {
      now: "2026-12-27T20:30:00Z", startsAt: "2026-12-25T20:30:00Z", endsAt: "2027-01-01T20:30:00Z",
      signedIn: true, choices, entries: current > 1 ? [] : [{
        ...choices[current], entryId: "entry-" + current, mine: true, votes: current ? 0 : 17,
        voted: false, canVote: false, tagline: "نمونه", maker: { handle: "sample" }, imageUrl: null,
      }],
    } });
  });
  await page.goto("/fa/vibe");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("انصراف از جام").click();
  await expect(page.getByText(/تمام رأی‌های این پروژه/)).toContainText("۱۷ رأی");
  await button("حفظ پروژهٔ فعلی").click();
  expect(changes).toEqual([]);
  await button("تعویض پروژه").click();
  await page.getByRole("combobox", { name: "پروژهٔ تو" }).click();
  await page.getByRole("option", { name: "مدار" }).click();
  await page.getByRole("checkbox", { name: /هوش مصنوعی/ }).check();
  await button("تأیید تعویض پروژه").click();
  await expect(page.locator("#cup-next")).toContainText("۰");
  await expect(page.locator("#cup-first")).toHaveCount(0);
  await button("انصراف از جام").click();
  await button("تأیید انصراف از جام").click();
  await expect(button("ثبت پروژه در جام")).toBeVisible();
  expect(changes).toEqual([
    { action: "replace", entryId: "entry-0", slug: "next" },
    { action: "withdraw", entryId: "entry-1" },
  ]);
});

test("entry invites testers without blocking progress or awarding Telegram votes", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 820 });
  let joined = false;
  const entry = { slug: "orbit", name: "Orbit", tagline: "Demo", maker: { handle: "sam" },
    entryId: "demo", votes: 0, mine: true, reviewed: false, feedbackCount: 0, eligible: false,
    testerCount: 1, testPrompt: "" };
  const question = "Could you export a PDF on mobile?";
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.route("**/api/posts", async route => {
    expect(route.request().postDataJSON()).toEqual({
      projectSlug: "orbit", kind: "discussion", topic: "feedback", title: "Request feedback", body: question,
    });
    entry.testPrompt = question;
    await route.fulfill({ json: { id: "request" } });
  });
  const others = [
    { ...entry, name: "Mint", slug: "mint", votes: 5, mine: false, canVote: true, testerCount: 3 },
    { ...entry, name: "Nova", slug: "nova", votes: 1, mine: false, canVote: true, testerCount: 0 },
  ];
  await page.route(/\/api\/vibe(?:\/entries)?$/, async route => {
    if (route.request().method() === "POST") {
      expect(route.request().postDataJSON()).toEqual({ slug: "orbit" });
      joined = true;
    }
    await route.fulfill({ json: {
      startsAt: "2026-12-25T20:30:00Z", endsAt: "2027-01-01T20:30:00Z", now: "2026-12-28T08:00:00Z",
      signedIn: true, choices: [{ name: "Orbit", slug: "orbit" }], entries: joined ? [...others, entry] : others,
    } });
  });
  await page.goto("/en/vibe");
  const join = page.getByRole("link", { name: "Join the Telegram group" });
  await expect(page.getByRole("button", { name: "Enter a project" })).toBeVisible();
  await expect(join).toHaveCount(0);
  await page.getByRole("button", { name: "Enter a project" }).click();
  await page.getByRole("checkbox", { name: /vibe-coded/ }).check();
  await page.getByRole("button", { name: "Confirm entry" }).click();
  await expect(join).toHaveAttribute("href", "https://t.me/vhousegroup");
  await expect(join).toHaveAttribute("target", "_blank");
  await expect(page.getByRole("progressbar")).toHaveAttribute("value", "0");
  await expect(page.getByRole("link", { name: "Test Nova" })).toHaveAttribute("href", "/en/projects/nova?cup=vibe");
  await page.getByRole("button", { name: "Least feedback" }).click();
  await expect(page.locator("li[id^=cup-]").first()).toHaveId("cup-nova");
  await page.getByLabel("What should testers try?").fill(question);
  await page.getByRole("button", { name: "Post test request" }).click();
  await expect(page.getByText("Your test request").locator("..")).toContainText(question);
  await page.getByRole("button", { name: "Copy test invitation" }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain(question + "\n" + new URL("/en/vibe?pick=orbit", page.url()).href);
  await page.getByRole("button", { name: "Not now" }).click();
  await page.reload();
  await expect(page.locator("#cup-orbit")).toBeVisible();
  await expect(join).toHaveCount(0);
  await expect(page.locator("#cup-orbit")).toContainText("Reviews given: 0/2");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test("the provisional winner ranks first even when another entry has more votes", async ({ page }) => {
  const entry = (slug: string, day: number, votes: number, feedbackCount: number) => ({
    slug, name: slug, tagline: "Test", maker: { handle: slug, name: slug }, eligible: feedbackCount >= 2, feedbackCount,
    testerCount: slug === "orbit" ? 0 : 3, enteredAt: `2026-12-${day}T08:00:00Z`, votes, voted: false, canVote: true, mine: false, imageUrl: null,
  });
  await page.route("**/api/vibe", route => route.fulfill({ json: {
    startsAt: "2026-12-25T20:30:00Z", endsAt: "2027-01-01T20:30:00Z", now: "2027-01-03T08:00:00Z",
    signedIn: false, choices: [], leaderSlug: "mint", entries: [entry("orbit", 26, 9, 1), entry("mint", 29, 4, 2)],
  } }));
  await page.goto("/en/vibe");
  await expect(page.getByText(/Provisional winner/)).toContainText("mint");
  await expect(page.locator("li[id^=cup-]").first()).toHaveId("cup-mint");
  await expect(page.locator("#cup-mint button[aria-label^='Vote']")).toHaveAttribute("aria-disabled", "true");
  await page.getByRole("button", { name: "Least feedback", exact: true }).click();
  await expect(page.locator("li[id^=cup-]").first()).toHaveId("cup-orbit");
  await page.getByRole("button", { name: "Newest", exact: true }).click();
  await expect(page.locator("li[id^=cup-]").first()).toHaveId("cup-mint");
  await expect(page.locator("#cup-mint a[href*='comments']")).toHaveAttribute("href", "/en/projects/mint?cup=vibe#comments");
});

test("visitors without a project get one to test, starting with the least reviewed", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const hydration: string[] = [];
  page.on("console", message => { if (/hydrat/i.test(message.text())) hydration.push(message.text()); });
  const entry = (slug: string, votes: number, testerCount: number) => ({
    slug, name: slug, tagline: "Test", maker: { handle: slug, name: slug }, enteredAt: "2026-12-27T08:00:00Z",
    eligible: false, feedbackCount: 1, votes, testerCount, testPrompt: "Try " + slug,
    voted: false, canVote: true, mine: false, reviewed: false, imageUrl: null,
  });
  await page.route("**/api/vibe", route => route.fulfill({ json: {
    startsAt: "2026-12-25T20:30:00Z", endsAt: "2027-01-01T20:30:00Z", now: "2026-12-28T08:00:00Z",
    signedIn: false, choices: [], leaderSlug: null, entries: [entry("mint", 5, 2), entry("nova", 1, 0)],
  } }));
  await page.goto("/en/vibe");
  const card = page.getByRole("region", { name: "Looking for a tester" });
  await expect(card).toContainText("Try nova");
  await card.getByRole("button", { name: "Show another" }).click();
  await expect(card.getByRole("link", { name: "Test mint" })).toHaveAttribute("href", "/en/projects/mint?cup=vibe");
  // The round closes at midnight, so the page names the last open minute of the final day.
  await expect(page.locator("main time").first()).toContainText("1 Jan 2027, 23:59");
  // New makers reach the form first. Returning makers sign in, so they do not publish a duplicate.
  await page.getByRole("button", { name: "Claim this spot" }).click();
  const choice = page.getByRole("region", { name: "Is your project on vhouse yet?" });
  await expect(choice).toBeFocused();
  await expect(choice).toBeInViewport();
  await expect(choice.getByRole("link", { name: /already here/ })).toHaveAttribute("href", "/en/login?next=%2Fvibe%3Fenter%3D1");
  await expect(choice.getByRole("link", { name: /add it now/ })).toHaveAttribute("href", "/en/submit?cup=vibe");
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(choice).toHaveCount(0);
  await page.getByRole("button", { name: "Enter a project" }).click();
  await expect(choice).toBeFocused();
  expect(hydration).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test("the steps follow an entry from testing to collecting votes", async ({ page }) => {
  let done = false;
  await page.route("**/api/vibe", route => route.fulfill({ json: {
    startsAt: "2026-12-25T20:30:00Z", endsAt: "2027-01-01T20:30:00Z", now: "2026-12-28T08:00:00Z",
    signedIn: true, choices: [], leaderSlug: null, entries: [
      { slug: "mint", name: "Mint", votes: 6, mine: false, canVote: true },
      { slug: "orbit", name: "Orbit", votes: 2, mine: true, canVote: false, entryId: "entry" },
    ].map(item => ({ ...item, tagline: "Test", maker: { handle: item.slug, name: item.name }, imageUrl: null, voted: false,
      enteredAt: "2026-12-27T08:00:00Z", testerCount: 0, testPrompt: "Try it", reviewed: false,
      feedbackCount: item.mine && done ? 2 : 1, eligible: item.mine && done })),
  } }));
  await page.goto("/en/vibe");
  const current = page.getByRole("list", { name: "How the cup works" }).locator("[aria-current=step]");
  await expect(current).toContainText("Test two projects");
  await expect(page.getByRole("progressbar")).toHaveAttribute("value", "1");
  await expect(page.getByText(/5 more votes to pass/)).toContainText("Mint");
  done = true;
  await expect(current).toContainText("Collect votes", { timeout: 12_000 });
  await expect(page.getByRole("progressbar")).toHaveCount(0);
});

test("finishing both tests moves the most voted entry to first place", async ({ page }) => {
  let tested = 1;
  const entry = (slug: string, votes: number, feedbackCount: number, mine = false) => ({
    slug, name: slug, tagline: "Test", maker: { handle: slug, name: slug }, eligible: feedbackCount >= 2, feedbackCount,
    enteredAt: "2026-12-27T08:00:00Z", votes, voted: false, canVote: !mine, mine, imageUrl: null, testerCount: 0,
    testPrompt: "Try it", reviewed: false, entryId: mine ? "entry" : undefined,
  });
  await page.route("**/api/vibe", route => route.fulfill({ json: {
    startsAt: "2026-12-25T20:30:00Z", endsAt: "2027-01-01T20:30:00Z", now: "2026-12-28T08:00:00Z", signedIn: true, choices: [],
    leaderSlug: tested > 1 ? "orbit" : "mint", entries: [entry("orbit", 9, tested, true), entry("mint", 4, 2), entry("nova", 1, 0)],
  } }));
  await page.goto("/en/vibe");
  const first = page.locator("li[id^=cup-]").first();
  await expect(first).toHaveId("cup-mint");
  await expect(first).toContainText("On track for the $20");
  await expect(page.locator("#cup-orbit")).toContainText("Tests left to take first place: 1");
  await expect(page.getByRole("img", { name: "Rank 2" })).toBeVisible();
  await expect(page.getByText("Finish your two tests to move up")).toBeVisible();
  tested = 2;
  await expect(first).toHaveId("cup-orbit", { timeout: 12_000 });
  await expect(first).toContainText("On track for the $20");
});

test("a vote pressed before signing in is cast once on return", async ({ page }) => {
  let signedIn = false;
  const votes: unknown[] = [];
  const mint = { slug: "mint", name: "Mint", tagline: "Test", maker: { handle: "mint", name: "Mint" }, eligible: false, feedbackCount: 0,
    enteredAt: "2026-12-27T08:00:00Z", votes: 0, voted: false, canVote: true, mine: false, imageUrl: null, testerCount: 0, testPrompt: null, reviewed: false };
  await page.route(/\/api\/vibe(?:\/votes)?$/, async route => {
    if (route.request().method() === "POST") votes.push(route.request().postDataJSON());
    const voted = votes.length > 0;
    await route.fulfill({ json: { startsAt: "2026-12-25T20:30:00Z", endsAt: "2027-01-01T20:30:00Z", now: "2026-12-28T08:00:00Z",
      signedIn, choices: [], leaderSlug: null, entries: [{ ...mint, votes: votes.length, voted, canVote: !voted }] } });
  });
  await page.goto("/en/vibe");
  await page.getByRole("button", { name: /^Vote · Mint/ }).click();
  await expect(page).toHaveURL(/\/en\/login\?next=/);
  const next = new URL(page.url()).searchParams.get("next")!;
  // The link itself must never vote for whoever opens it.
  expect(next).toBe("/vibe?pick=mint");
  signedIn = true;
  await page.goto("/en" + next);
  await expect(page.getByText("Your vote is in.")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: /^Voted · Mint/ })).toBeVisible();
  expect(votes).toEqual([{ slug: "mint" }]);
});

test("a visitor writes cup feedback before signing in", async ({ page }) => {
  const maker = { email: "maker@vhouse.local", password: "VHouse-demo-2026" };
  const { handle } = await (await page.request.post("/api/auth/login", { data: maker })).json();
  const projects: { slug: string; maker: { handle: string } }[] = await (await page.request.get("/api/projects")).json();
  const { slug } = projects.find(project => project.maker.handle !== handle)!;
  await page.context().clearCookies();
  await page.goto(`/en/projects/${encodeURIComponent(slug)}?cup=vibe#comments`);
  const body = page.locator('#comments textarea[name="body"]').first();
  const text = "I opened the main screen on my phone and finished the first task in a minute.";
  await body.fill(text);
  await page.getByRole("button", { name: "Sign in to post" }).click();
  await expect(page).toHaveURL(/\/en\/login\?next=/);
  const next = new URL(page.url()).searchParams.get("next")!;
  expect((await page.request.post("/api/auth/login", { data: maker })).ok()).toBe(true);
  await page.goto("/en" + next);
  await expect(body).toHaveValue(text);
  await expect(page.getByRole("button", { name: "Post comment", exact: true })).toBeEnabled();
});

test("the cup turns, answers a press and leaves the page still", async ({ page }) => {
  await page.goto("/en/vibe");
  const cup = page.getByRole("button", { name: "Spin the cup" });
  await expect(cup).toHaveAttribute("data-live", "true");
  const frame = () => cup.locator("canvas").evaluate(el => (el as HTMLCanvasElement).toDataURL());
  const first = await frame();
  await expect.poll(frame).not.toBe(first);
  await cup.press("Enter");
  const box = (await cup.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 90, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();
  await expect(page).toHaveURL(/\/en\/vibe$/);
  expect(await page.evaluate(() => scrollY)).toBe(0);

  // Without motion the cup stays still until someone turns it.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await expect(cup).toHaveAttribute("data-live", "true");
  const still = await frame();
  await page.waitForTimeout(400);
  expect(await frame()).toBe(still);
  await cup.press("Enter");
  expect(await frame()).not.toBe(still);
});

test("held votes and removed projects are explained to the people they concern", async ({ page }) => {
  let voted = false, removed = false;
  const mint = { slug: "mint", name: "Mint", tagline: "Test", maker: { handle: "mint", name: "Mint" }, eligible: false, feedbackCount: 0,
    enteredAt: "2026-12-27T08:00:00Z", votes: 4, mine: false, imageUrl: null, testerCount: 0, testPrompt: null, reviewed: false };
  await page.route(/\/api\/vibe(?:\/votes)?$/, async route => {
    if (route.request().method() === "POST") voted = true;
    await route.fulfill({ json: { startsAt: "2026-12-25T20:30:00Z", endsAt: "2027-01-01T20:30:00Z", now: "2026-12-28T08:00:00Z",
      signedIn: true, choices: [], leaderSlug: null, entries: [{ ...mint, voted, checking: voted, canVote: !voted }],
      removed: removed ? { name: "Orbit", reason: "Votes came from the owner's accounts." } : null } });
  });
  await page.goto("/en/vibe");
  await page.getByRole("button", { name: /^Vote · Mint/ }).click();
  await expect(page.getByText("Your vote is saved. We check it before it counts.")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Vote being checked · Mint · 4 votes/ })).toBeVisible();

  removed = true;
  await page.reload();
  await expect(page.getByRole("heading", { name: /Orbit.* was removed from the cup/ })).toBeVisible();
  await expect(page.getByText("Votes came from the owner's accounts.")).toBeVisible();
  // Entering again would only fail, so it is not offered.
  await expect(page.getByRole("button", { name: "Enter a project" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Claim this spot" })).toHaveCount(0);
});

test("a closed cup names the winner only after an admin confirms it", async ({ page }) => {
  let result: object | null = null;
  const entry = { slug: "mint", name: "Mint", tagline: "Test", maker: { handle: "mint", name: "Mint" }, eligible: true, feedbackCount: 2,
    enteredAt: "2026-12-27T08:00:00Z", votes: 4, voted: false, canVote: true, mine: false, imageUrl: null, testerCount: 0, testPrompt: null, reviewed: false };
  await page.route("**/api/vibe", route => route.fulfill({ json: { startsAt: "2026-12-25T20:30:00Z", endsAt: "2027-01-01T20:30:00Z",
    now: "2027-01-02T08:00:00Z", signedIn: false, choices: [], leaderSlug: "mint", entries: [entry], result } }));
  await page.goto("/en/vibe");
  await expect(page.getByText("Provisional winner")).toBeVisible();
  await expect(page.getByText("Voting has closed. Standings are subject to review.")).toBeVisible();
  result = { slug: "mint", name: "Mint" };
  await page.reload();
  await expect(page.getByText(/^\s*Winner · Mint/)).toBeVisible();
  await expect(page.getByText("Standings are subject to review")).toHaveCount(0);
});

test("home shows no cup banner while the cup is switched off", async ({ page }) => {
  const asked = page.waitForResponse("**/api/vibe/schedule");
  await page.route("**/api/vibe/schedule", route => route.fulfill({ json: { enabled: false } }));
  await page.goto("/en");
  await asked;
  await expect(page.locator("[data-vibe-banner]")).toHaveCount(0);
});

test("a deadline at another hour is shown as it is", async ({ page }) => {
  await page.route("**/api/vibe", route => route.fulfill({ json: { startsAt: "2026-12-25T20:30:00Z", endsAt: "2027-01-01T15:00:00Z",
    now: "2026-12-29T08:00:00Z", signedIn: false, choices: [], leaderSlug: null, entries: [], result: null } }));
  await page.goto("/fa/vibe");
  await expect(page.locator("time[title]").first()).toContainText("۱۸:۳۰");
});
