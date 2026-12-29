import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { Database } from "../src/database";
import { hashPassword } from "../src/identity";
import { shiftDay, tehranDay, tehranWeekStart } from "../src/time";
import { reviewedProjects } from "../src/vibe";
import { cupRound, currentCup } from "../src/vibe-campaign";
import { findHolds, findSignals, isDisposable, mailbox, publicNetwork, VibeGuard } from "../src/vibe-guard";
import { VibeReview } from "../src/vibe-review";
import { startTestApp } from "./test-app";

test("aliases of one mailbox match, and different people do not", () => {
  assert.equal(mailbox("A.b+cup@googlemail.com"), "ab@gmail.com");
  assert.equal(mailbox("sara+2@example.com"), "sara@example.com");
  assert.notEqual(mailbox("a.b@example.com"), mailbox("ab@example.com"));
  assert.ok(isDisposable("x@Mailinator.com"));
  assert.ok(isDisposable("x@inbox.yopmail.com"));
  assert.ok(!isDisposable("x@notmailinator.com"));
});

test("only public addresses identify a network", () => {
  for (const ip of [undefined, "", "127.0.0.1", "::1", "10.1.2.3", "172.20.0.4", "192.168.1.9", "100.64.3.2", "::ffff:10.0.0.1", "fe80::1%eth0", "fd00::1"]) {
    assert.equal(publicNetwork(ip), null, String(ip));
  }
  assert.equal(publicNetwork("::ffff:5.160.1.2"), "5.160.1.2");
  assert.equal(publicNetwork("2a01:5ec0:1:2:3:4:5:6"), publicNetwork("2a01:5ec0:1:2::9"));
  assert.notEqual(publicNetwork("2a01:5ec0:1:2::9"), publicNetwork("2a01:5ec0:1:3::9"));
});

test("the first vote stands and repeats wait with a reason", () => {
  const vote = (userId: string, device: string | null, email = userId + "@example.com") => ({ userId, device, user: { email } });
  const holds = findHolds({ emails: ["owner@gmail.com"], devices: ["owner-browser", null] }, [
    vote("a", "one"), vote("b", "one"), vote("c", "two"), vote("d", null), vote("e", null),
    vote("f", "owner-browser"), vote("g", "three", "o.wner+x@gmail.com"), vote("h", "four", "c+1@example.com"), vote("i", "five", "i@yopmail.com"),
  ]);
  assert.deepEqual(Object.fromEntries(holds), {
    b: "same_device", f: "owner_device", g: "owner_email", h: "same_email", i: "disposable_email",
  });
});

test("weak signals describe a vote", () => {
  const startsAt = new Date("2026-12-26T00:00:00Z");
  const vote = (network: string | null, minutes: number, created: string, activity = 0) => ({
    network, createdAt: new Date(startsAt.getTime() + minutes * 60_000),
    user: { createdAt: new Date(created), _count: { vibeVotes: 1, projects: 0, posts: activity } },
  });
  const votes = [0, 1, 2, 3, 4, 5].map(minute => vote(minute < 3 ? "cafe" : null, minute, "2026-12-27T00:00:00Z"));
  assert.deepEqual(findSignals(votes[0], votes, { network: "cafe", startsAt }), ["owner_network", "shared_network", "new_account", "only_vote", "burst"]);
  const regular = vote("home", 600, "2026-01-01T00:00:00Z", 3);
  assert.deepEqual(findSignals(regular, [...votes, regular], { network: "cafe", startsAt }), []);
});

test("a few repeated words are not a test", () => {
  const review = (body: string) => [{ body, project: { slug: "p", makerId: "x", coOwners: [] } }];
  assert.equal(reviewedProjects("me", review("خیلی خوب بود ".repeat(6))).size, 0);
  assert.equal(reviewedProjects("me", review("فایل خروجی را با گوشی گرفتم و دکمهٔ دانلود زیر کیبورد ماند.")).size, 1);
});

test("suspicious cup votes wait, and only another admin decides", async t => {
  process.env.VIBE_START_DATE = tehranWeekStart();
  process.env.COOKIE_SECURE = "false";
  process.env.TRUST_PROXY_HOPS = "1";
  process.env.COMMUNITY_ADMIN_HANDLES = "judge";
  t.after(() => { delete process.env.TRUST_PROXY_HOPS; delete process.env.COMMUNITY_ADMIN_HANDLES; });
  const { app, base } = await startTestApp(t);
  const db = app.get(Database);
  const passwordHash = await hashPassword("example-passphrase");

  /** One browser keeps its cookies when someone signs out and uses another account. */
  function browser(ip: string) {
    const jar = new Map<string, string>();
    const send = async (path: string, body?: object) => {
      const response = await fetch(base + path, {
        method: body ? "POST" : "GET", body: body && JSON.stringify(body),
        headers: { "Content-Type": "application/json", "X-Forwarded-For": ip, cookie: [...jar].map(pair => pair.join("=")).join("; ") },
      });
      for (const cookie of response.headers.getSetCookie()) {
        const [name, value] = cookie.split(";")[0].split("=");
        jar.set(name, value);
      }
      return response;
    };
    return { send, as: async (handle: string) => {
      const { email } = await db.user.findUniqueOrThrow({ where: { handle } });
      assert.equal((await send("/auth/login", { email, password: "example-passphrase" })).status, 200);
    } };
  }
  const person = (handle: string, email = handle + "@example.com") => db.user.create({ data: { handle, name: handle, email, passwordHash } });
  for (const handle of ["owner", "rival", "alt", "first", "second", "honest", "judge"]) await person(handle);
  await person("alias", "honest+2@example.com");
  for (const handle of ["owner", "rival", "judge"]) {
    await db.project.create({ data: {
      slug: handle + "-app", name: handle, tagline: handle, description: handle, website: "", tags: [], category: "dev",
      stage: "idea", art: "code", maker: { connect: { handle } },
    } });
  }
  const ownerBrowser = browser("5.160.1.1");
  await ownerBrowser.as("owner");
  assert.equal((await ownerBrowser.send("/vibe/entries", { slug: "owner-app" })).status, 201);
  const rivalBrowser = browser("5.160.1.2");
  await rivalBrowser.as("rival");
  assert.equal((await rivalBrowser.send("/vibe/entries", { slug: "rival-app" })).status, 201);

  const vote = async (from: ReturnType<typeof browser>, handle: string) => {
    await from.as(handle);
    const response = await from.send("/vibe/votes", { slug: "owner-app" });
    assert.equal(response.status, 201);
    return (await response.json()).entries.find((entry: { slug: string }) => entry.slug === "owner-app");
  };
  // The owner's own browser with a second account.
  const own = await vote(ownerBrowser, "alt");
  assert.deepEqual([own.votes, own.voted, own.checking, own.canVote], [0, true, true, false]);
  // One shared browser, then one mailbox on two browsers.
  const shared = browser("5.160.1.3");
  assert.equal((await vote(shared, "first")).votes, 1);
  assert.equal((await vote(shared, "second")).votes, 1);
  // Phones behind one address are normal here, so a shared network never holds a vote.
  const honest = await vote(browser("5.160.1.3"), "honest");
  assert.deepEqual([honest.votes, honest.checking], [2, false]);
  assert.equal((await vote(browser("5.160.1.9"), "alias")).votes, 2);

  const saved = await db.vibeVote.findMany({ select: { reason: true, device: true, network: true, user: { select: { handle: true } } } });
  assert.deepEqual(Object.fromEntries(saved.map(row => [row.user.handle, row.reason])), {
    alt: "owner_device", first: null, second: "same_device", honest: null, alias: "same_email",
  });
  assert.ok(saved.every(row => /^[a-f0-9]{64}$/.test(row.device ?? "") && /^[a-f0-9]{64}$/.test(row.network ?? "")));

  // Only admins see the review, and it never exposes addresses, browser codes or emails.
  assert.equal((await browser("5.160.1.4").send("/admin/vibe")).status, 401);
  assert.equal((await rivalBrowser.send("/admin/vibe")).status, 403);
  const judge = browser("5.160.1.5");
  await judge.as("judge");
  const listed = await judge.send("/admin/vibe");
  assert.equal(listed.status, 200);
  const text = await listed.text();
  assert.ok(!/@example\.com|5\.160|"device"|"network"/.test(text));
  const review = JSON.parse(text);
  const entry = review.entries.find((row: { project: { slug: string } }) => row.project.slug === "owner-app");
  assert.deepEqual([entry.counted, entry.held, entry.excluded], [2, 3, 0]);
  const id = (handle: string) => entry.votes.find((row: { handle: string }) => row.handle === handle).userId;
  assert.ok(entry.votes.find((row: { handle: string }) => row.handle === "alt").signals.includes("owner_network"));

  const decide = (body: object) => judge.send("/admin/vibe/votes", { entryId: entry.id, ...body });
  assert.equal((await rivalBrowser.send("/admin/vibe/votes", { entryId: entry.id, userIds: [id("first")], status: "excluded", note: "mine now" })).status, 403);
  assert.equal((await decide({ userIds: [id("alt")], status: "excluded" })).status, 400);
  assert.equal((await decide({ userIds: [id("alt")], status: "excluded", note: "Owner's second account" })).status, 201);
  assert.equal((await decide({ userIds: [id("second")], status: "counted" })).status, 201);
  // Later automatic checks keep what a person decided.
  await app.get(VibeGuard).settle(entry.id);
  const board = async (from = browser("5.160.1.4")) => (await from.send("/vibe")).json();
  assert.equal((await board()).entries.find((row: { slug: string }) => row.slug === "owner-app").votes, 3);

  // A removed project disappears for others, and its owner cannot start over.
  assert.equal((await judge.send("/admin/vibe/entries", { entryId: entry.id, disqualified: true, note: "Bought votes" })).status, 201);
  assert.deepEqual((await board()).entries.map((row: { slug: string }) => row.slug), ["rival-app"]);
  assert.equal((await board()).removed, null);
  await ownerBrowser.as("owner");
  assert.deepEqual((await board(ownerBrowser)).removed, { name: "owner", reason: "Bought votes" });
  assert.equal((await ownerBrowser.send("/vibe/entries/change", { action: "withdraw", entryId: entry.id })).status, 409);
  assert.equal((await ownerBrowser.send("/vibe/entries", { slug: "owner-app" })).status, 409);
  assert.equal((await judge.send("/vibe/votes", { slug: "owner-app" })).status, 404);
  assert.equal((await judge.send("/admin/vibe/entries", { entryId: entry.id, disqualified: false })).status, 201);
  assert.equal((await board()).entries[0].votes, 3);

  // An admin who competes cannot judge their own project.
  await judge.send("/vibe/entries", { slug: "judge-app" });
  const mine = await db.vibeEntry.findFirstOrThrow({ where: { project: { slug: "judge-app" } } });
  assert.equal((await judge.send("/admin/vibe/entries", { entryId: mine.id, disqualified: true, note: "testing" })).status, 403);

  const log = await db.vibeDecision.findMany({ orderBy: { createdAt: "asc" }, select: { action: true, voter: true, admin: true } });
  assert.deepEqual(log.map(row => row.action), ["vote_excluded", "vote_counted", "entry_disqualified", "entry_restored"]);
  assert.ok(log.every(row => row.admin === "judge"));

  // Evidence stays 30 days after the round, then goes. Votes and decisions stay.
  const { round, endsAt } = cupRound();
  const later = (days: number) => new Date(endsAt.getTime() + days * 86_400_000);
  await app.get(VibeGuard).forget(later(29));
  assert.ok(await db.vibeVote.count({ where: { device: { not: null } } }));
  await app.get(VibeGuard).forget(later(31));
  assert.equal(await db.vibeVote.count({ where: { OR: [{ device: { not: null } }, { network: { not: null } }] } }), 0);
  assert.equal(await db.vibeEntry.count({ where: { device: { not: null } } }), 0);
  assert.equal(await db.vibeVote.count(), 5);
  assert.ok(tehranDay() >= round);
});

test("after the deadline an admin confirms the winner, records the prize and keeps a copy", async t => {
  process.env.VIBE_START_DATE = shiftDay(tehranWeekStart(), -7);
  process.env.COOKIE_SECURE = "false";
  process.env.COMMUNITY_ADMIN_HANDLES = "judge";
  t.after(() => { delete process.env.COMMUNITY_ADMIN_HANDLES; delete process.env.VIBE_START_DATE; });
  const { app, base } = await startTestApp(t);
  const db = app.get(Database);
  const { round, startsAt } = cupRound();
  const passwordHash = await hashPassword("example-passphrase");
  const user = (handle: string) => db.user.create({ data: { handle, name: handle, email: handle + "@example.com", passwordHash, createdAt: startsAt } });
  const [ada, bob, one, two, judge] = [await user("ada"), await user("bob"), await user("one"), await user("two"), await user("judge")];
  const enter = async (owner: { id: string }, slug: string, minutes: number) => db.vibeEntry.create({ data: {
    round, owner: { connect: { id: owner.id } }, enteredAt: new Date(startsAt.getTime() + minutes * 60_000),
    project: { create: { slug, name: slug, tagline: slug, description: slug, website: "", tags: [], category: "dev", stage: "idea", art: "code", makerId: owner.id } },
  } });
  const a = await enter(ada, "ada-app", 1);
  const b = await enter(bob, "bob-app", 2);
  const vote = (entryId: string, voter: { id: string }, status = "counted") => db.vibeVote.create({ data: { entryId, userId: voter.id, status, createdAt: new Date(startsAt.getTime() + 3_600_000) } });
  await vote(a.id, one);
  await vote(b.id, one);
  await vote(b.id, two, "held");
  // Ada finished both tests; Bob did not.
  await db.project.create({ data: { slug: "other", name: "other", tagline: "other", description: "other", website: "", tags: [], category: "dev", stage: "idea", art: "code", makerId: one.id } });
  for (const [slug, body] of [["bob-app", "I exported the file but the progress bar stayed at zero."], ["other", "I tried signing in on mobile and the keyboard covered the form."]]) {
    await db.post.create({ data: { kind: "discussion", title: "Test", body, createdAt: new Date(startsAt.getTime() + 7_200_000), maker: { connect: { id: ada.id } }, project: { connect: { slug } } } });
  }

  const login = await fetch(base + "/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: judge.email, password: "example-passphrase" }) });
  const cookie = login.headers.getSetCookie()[0].split(";")[0];
  const get = async (path: string, as = cookie) => fetch(base + path, { headers: { cookie: as } });
  const post = (path: string, body: object) => fetch(base + path, { method: "POST", headers: { cookie, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const result = (body: object) => post("/admin/vibe/result", body);

  // The closing copy is saved once and later decisions do not change it.
  const review = app.get(VibeReview);
  await review.keepClosing();
  assert.equal((await get("/admin/vibe/export/closed", "")).status, 401);
  assert.equal((await get("/admin/vibe/export/confirmed")).status, 404);
  assert.equal((await get("/admin/vibe/export/anything")).status, 400);

  const first = await (await get("/admin/vibe")).json();
  assert.equal(first.leaderId, a.id);
  assert.equal(first.result, null);
  assert.deepEqual([first.stats.entries, first.stats.qualified, first.stats.votes, first.stats.held, first.stats.voters, first.stats.people, first.stats.newPeople], [2, 1, 2, 1, 2, 4, 4]);
  const overview = await (await get("/admin/overview")).json();
  assert.deepEqual([overview.counts.cupEntries, overview.counts.cupHeld], [2, 1]);

  assert.equal((await result({ action: "confirm", entryId: a.id })).status, 409, "held votes come first");
  assert.equal((await post("/admin/vibe/votes", { entryId: b.id, userIds: [two.id], status: "counted" })).status, 201);
  assert.equal((await result({ action: "confirm", entryId: b.id })).status, 409, "only the leader the admin saw");
  assert.equal((await result({ action: "paid", note: "receipt 12" })).status, 404);
  const both = await Promise.all([result({ action: "confirm", entryId: a.id }), result({ action: "confirm", entryId: a.id })]);
  assert.deepEqual(both.map(({ status }) => status).sort(), [201, 409]);

  const board = async () => (await fetch(base + "/vibe")).json();
  assert.deepEqual([(await board()).leaderSlug, (await board()).result], ["ada-app", { slug: "ada-app", name: "ada-app" }]);
  // A confirmed result survives a comment that disappears, and nobody can change votes under it.
  await db.post.updateMany({ data: { hidden: true } });
  assert.equal((await board()).leaderSlug, "ada-app");
  assert.equal((await board()).entries.find((entry: { slug: string }) => entry.slug === "ada-app").eligible, true);
  assert.equal((await post("/admin/vibe/votes", { entryId: a.id, userIds: [one.id], status: "excluded", note: "too late" })).status, 409);
  assert.equal((await post("/admin/vibe/entries", { entryId: a.id, disqualified: true, note: "too late" })).status, 409);

  assert.equal((await result({ action: "paid", note: "" })).status, 400);
  const paid = await (await result({ action: "paid", note: "receipt 12" })).json();
  assert.equal(paid.result.email, "ada@example.com");
  assert.equal(paid.result.paidNote, "receipt 12");
  assert.equal(paid.result.ownerId, undefined);
  assert.equal((await result({ action: "paid", note: "receipt 13" })).status, 409);
  assert.equal((await result({ action: "reopen", note: "appeal" })).status, 409, "a paid prize cannot be reopened");
  assert.equal((await result({ action: "unpaid", note: "wrong entry" })).status, 201);
  assert.equal((await result({ action: "reopen", note: "appeal" })).status, 201);
  assert.equal((await board()).result, null);

  const closed = await (await get("/admin/vibe/export/closed")).json();
  const confirmed = await (await get("/admin/vibe/export/confirmed")).text();
  assert.equal(closed.entries.find((entry: { id: string }) => entry.id === b.id).held, 1);
  assert.equal(closed.decisions.length, 0);
  assert.ok(confirmed.includes("result_confirmed"));
  assert.ok(!confirmed.includes("@example.com"));

  // An admin with a project in the cup cannot judge rivals either.
  await enter(judge, "judge-app", 3);
  assert.equal((await post("/admin/vibe/votes", { entryId: b.id, userIds: [two.id], status: "excluded", note: "rival" })).status, 403);
  assert.equal((await result({ action: "confirm", entryId: null })).status, 403);
});

test("an admin sets the dates, switches the cup off and starts the next round", async t => {
  process.env.COOKIE_SECURE = "false";
  process.env.COMMUNITY_ADMIN_HANDLES = "judge";
  t.after(() => { delete process.env.COMMUNITY_ADMIN_HANDLES; });
  const { app, base } = await startTestApp(t);
  const db = app.get(Database);
  const passwordHash = await hashPassword("example-passphrase");
  const [judge, ada] = await Promise.all(["judge", "ada"].map(handle =>
    db.user.create({ data: { handle, name: handle, email: handle + "@example.com", passwordHash } })));
  await db.project.create({ data: { slug: "ada-app", name: "ada", tagline: "a", description: "a", website: "", tags: [], category: "dev", stage: "idea", art: "code", makerId: ada.id } });
  const signIn = async (email: string) => {
    const login = await fetch(base + "/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: "example-passphrase" }) });
    const cookie = login.headers.getSetCookie()[0].split(";")[0];
    return (path: string, body: object) => fetch(base + path, { method: "POST", headers: { cookie, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  };
  const admin = await signIn(judge.email);
  const maker = await signIn(ada.email);
  const change = (body: object) => admin("/admin/vibe/campaign", body);
  const schedule = async () => (await fetch(base + "/vibe/schedule")).json();
  const at = (hours: number) => new Date(Math.floor(Date.now() / 60_000) * 60_000 + hours * 3_600_000).toISOString();

  // Nothing is public until someone turns it on.
  assert.deepEqual(await schedule(), { enabled: false });
  assert.equal((await fetch(base + "/vibe")).status, 404);
  assert.equal((await maker("/vibe/entries", { slug: "ada-app" })).status, 404);
  assert.equal((await maker("/admin/vibe/campaign", { action: "show", round: "x", enabled: true })).status, 403);

  const { round } = await currentCup(db);
  assert.equal((await change({ action: "dates", round, startsAt: at(2), endsAt: at(1) })).status, 400);
  assert.equal((await change({ action: "dates", round, startsAt: at(-48), endsAt: at(-24) })).status, 400);
  assert.equal((await change({ action: "dates", round, startsAt: at(-1), endsAt: at(24 * 90) })).status, 400);
  assert.equal((await change({ action: "dates", round: "another", startsAt: at(-1), endsAt: at(5) })).status, 409);
  assert.equal((await change({ action: "dates", round, startsAt: at(-1), endsAt: at(5) })).status, 201);
  assert.deepEqual(await schedule(), { enabled: false }, "dates alone publish nothing");
  assert.equal((await change({ action: "show", round, enabled: true })).status, 201);
  const open = await schedule();
  assert.deepEqual([open.enabled, open.startsAt, open.endsAt], [true, at(-1), at(5)]);
  assert.equal((await maker("/vibe/entries", { slug: "ada-app" })).status, 201);
  assert.equal((await change({ action: "dates", round, startsAt: at(1), endsAt: at(5) })).status, 400, "the first entry stays inside the round");

  // Off hides everything and loses nothing.
  assert.equal((await change({ action: "show", round, enabled: false })).status, 201);
  for (const path of ["/vibe/entries", "/vibe/votes"]) assert.equal((await maker(path, { slug: "ada-app" })).status, 404);
  assert.equal((await fetch(base + "/vibe")).status, 404);
  assert.equal((await change({ action: "show", round, enabled: true })).status, 201);
  assert.equal((await (await fetch(base + "/vibe")).json()).entries.length, 1);

  // Close it, extend it and close it again: the closing copy follows the last deadline.
  const move = (hours: number) => db.vibeCampaign.update({ where: { round }, data: { endsAt: new Date(Date.now() + hours * 3_600_000) } });
  const copy = () => db.vibeSnapshot.findUnique({ where: { round_kind: { round, kind: "closed" } } });
  await move(-0.5);
  await app.get(VibeReview).keepClosing();
  const before = await copy();
  assert.ok(before);
  assert.equal((await change({ action: "dates", round, startsAt: at(-1), endsAt: at(3) })).status, 201);
  await app.get(VibeReview).keepClosing(new Date(Date.now() + 4 * 3_600_000));
  assert.ok((await copy())!.createdAt > before.createdAt);

  await move(-0.1);
  assert.equal((await change({ action: "next", round, startsAt: at(24), endsAt: at(48) })).status, 409, "the result comes first");
  assert.equal((await admin("/admin/vibe/result", { action: "confirm", entryId: null })).status, 201);
  assert.equal((await change({ action: "dates", round, startsAt: at(-1), endsAt: at(6) })).status, 409);
  assert.equal((await change({ action: "next", round, startsAt: at(-0.5), endsAt: at(48) })).status, 400, "rounds do not overlap");
  const next = await (await change({ action: "next", round, startsAt: at(24), endsAt: at(48) })).json();
  assert.notEqual(next.round, round);
  assert.deepEqual([next.enabled, next.entries.length, next.result], [true, 0, null]);
  assert.equal(next.decisions[0].action, "round_started");
  assert.equal(await db.vibeEntry.count({ where: { round } }), 1, "the finished round is kept");
  assert.equal((await maker("/vibe/entries", { slug: "ada-app" })).status, 400, "the next round has not opened");

  const log = await db.vibeDecision.findMany({ where: { round }, orderBy: { createdAt: "asc" }, select: { action: true } });
  assert.deepEqual(log.map(({ action }) => action), ["dates_changed", "campaign_on", "campaign_off", "campaign_on", "dates_changed", "result_confirmed"]);
});
