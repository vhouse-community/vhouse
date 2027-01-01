import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { Database } from "../src/database";
import { reviewedProjects } from "../src/vibe";
import { cupRound, requireOpen } from "../src/vibe-campaign";
import { tehranWeekStart } from "../src/time";
import { registerAccount, verificationMailbox } from "./auth-helpers";
import { startTestApp } from "./test-app";

test("the cup opens at Tehran Saturday midnight and excludes the next Saturday", () => {
  const cup = cupRound("2026-12-26");
  assert.throws(() => cupRound("2026-12-27"));
  assert.throws(() => requireOpen(cup, new Date("2026-12-25T20:29:59.999Z")));
  requireOpen(cup, new Date("2026-12-25T20:30:00Z"));
  requireOpen(cup, new Date("2027-01-01T20:29:59.999Z"));
  assert.throws(() => requireOpen(cup, new Date("2027-01-01T20:30:00Z")));
});

test("cup entries and votes are owner-checked, unique, ranked and isolated", async t => {
  process.env.VIBE_START_DATE = tehranWeekStart();
  process.env.COOKIE_SECURE = "false";
  const { app, base } = await startTestApp(t);
  const db = app.get(Database);
  const mailbox = verificationMailbox(t);
  const post = (path: string, body: object, cookie = "") => fetch(base + path, {
    method: "POST", headers: { cookie, "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  async function maker(handle: string) {
    const cookie = await registerAccount(mailbox, post, {
      handle, name: handle, email: handle + "@example.com", password: "example-passphrase",
    });
    const { id } = await db.user.findUniqueOrThrow({ where: { handle } });
    return { cookie, id };
  }
  const a = await maker("maker_one");
  const b = await maker("maker_two");
  const c = await maker("maker_three");
  for (const [slug, owner] of [["first", a], ["second", b], ["third", a]] as const) {
    await db.project.create({ data: {
      slug, name: slug, tagline: slug, description: slug, website: "", tags: [], category: "dev",
      stage: "idea", art: "code", makerId: owner.id, demoVotes: 99,
      coOwners: slug === "first" ? { connect: { id: c.id } } : undefined,
    } });
  }
  const enter = (slug: string, cookie?: string) => post("/vibe/entries", { slug }, cookie);
  const vote = (slug: string, cookie?: string) => post("/vibe/votes", { slug }, cookie);
  assert.equal((await enter("first")).status, 401);
  assert.equal((await enter("first", c.cookie)).status, 403);
  assert.equal((await enter("first", a.cookie)).status, 201);
  assert.equal((await enter("third", a.cookie)).status, 409);
  assert.equal((await enter("second", b.cookie)).status, 201);
  assert.equal((await vote("third", b.cookie)).status, 404);
  assert.equal((await vote("first")).status, 401);
  assert.equal((await vote("first", c.cookie)).status, 403);
  assert.equal((await vote("first", a.cookie)).status, 403);
  const results = await Promise.all([vote("second", c.cookie), vote("second", c.cookie)]);
  assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
  const result = await results.find(r => r.ok)!.json();
  assert.equal(result.entries[0].slug, "second");
  assert.equal(result.entries[0].voted, true);
  assert.equal(result.entries[0].votes, 1);
  assert.equal((await vote("first", b.cookie)).status, 201);
  const board = await (await fetch(base + "/vibe")).json();
  const schedule = await (await fetch(base + "/vibe/schedule")).json();
  assert.deepEqual(Object.keys(schedule).sort(), ["enabled", "endsAt", "now", "startsAt"]);
  assert.equal(schedule.startsAt, board.startsAt);
  assert.equal(schedule.endsAt, board.endsAt);
  assert.ok(Date.parse(schedule.now) >= Date.parse(board.now));
  assert.equal(board.entries[0].slug, "first");
  assert.equal(board.entries[0].voted, false);
  assert.deepEqual(board.choices, []);
  assert.equal(await db.vote.count(), 0);

  // The earlier tied entry is still ranked first, but has not qualified.
  assert.equal(board.leaderSlug, null);
  const review = async (slug: string, body: string, createdAt = new Date()) => db.post.create({
    data: { kind: "discussion", title: "Test feedback", body, createdAt,
      maker: { connect: { id: b.id } }, project: { connect: { slug } } },
  });
  const firstText = "I exported the file but the progress bar stayed at zero.";
  const secondText = "I tried signing in on mobile and the keyboard covered the form.";
  await review("first", firstText, cupRound().startsAt);
  await review("third", firstText.toUpperCase()+"!");
  await review("third", secondText, cupRound().endsAt);
  const progress = async () => (await fetch(base+"/vibe", { headers: { cookie: b.cookie } })).json();
  assert.equal((await progress()).entries[1].feedbackCount, 1);
  const valid = await review("third", secondText);
  await db.post.create({ data: {
    kind: "discussion", topic: "feedback", title: "Test request", body: "Can you find the export button?",
    maker: { connect: { id: a.id } }, project: { connect: { slug: "first" } },
  } });
  await db.post.create({ data: {
    kind: "discussion", topic: "feedback", title: "Fake request", body: "Do not replace an owner request.",
    maker: { connect: { id: b.id } }, project: { connect: { slug: "first" } },
  } });
  const qualified = await progress();
  assert.equal(qualified.entries[0].testerCount, 1);
  assert.equal(qualified.entries[0].testPrompt, "Can you find the export button?");
  assert.equal(qualified.entries[0].posts, undefined);
  assert.equal(qualified.entries[0].canVote, false);
  assert.equal(qualified.entries[1].testerCount, 0);
  assert.equal(qualified.leaderSlug, "second");
  assert.equal(qualified.entries[0].reviewed, true);
  assert.equal(qualified.entries[1].eligible, true);
  assert.equal(qualified.entries[1].maker.posts, undefined);
  await db.post.update({ where: { id: valid.id }, data: { hidden: true } });
  assert.equal((await progress()).leaderSlug, null);
  await db.post.update({ where: { id: valid.id }, data: { hidden: false } });
  const commentPath = base + "/posts/" + valid.id;
  const removeComment = (cookie = "") => fetch(commentPath + "/comment", { method: "DELETE", headers: { cookie } });
  assert.equal((await removeComment()).status, 401);
  assert.equal((await removeComment(a.cookie)).status, 404, "Project owners cannot delete someone else's comment");
  assert.equal((await fetch(commentPath)).status, 200);
  assert.equal((await removeComment(b.cookie)).status, 204);
  assert.equal((await fetch(commentPath)).status, 404);
  assert.equal((await progress()).leaderSlug, null, "Deleted comments no longer count toward cup qualification");

  const own = await (await fetch(base + "/vibe", { headers: { cookie: a.cookie } })).json();
  const entryId = own.entries[0].entryId;
  assert.ok(entryId);
  assert.equal(board.entries[0].entryId, undefined);
  const original = await db.project.findUniqueOrThrow({ where: { slug: "first" } });
  await db.vote.create({ data: { projectId: original.id, userId: b.id } });
  const change = (body: object, cookie?: string) => post("/vibe/entries/change", body, cookie);
  const withdraw = { action: "withdraw", entryId };
  const replace = { action: "replace", entryId, slug: "third" };
  assert.equal((await change(withdraw)).status, 401);
  assert.equal((await change(withdraw, c.cookie)).status, 409);
  assert.equal((await change({ ...replace, slug: "second" }, a.cookie)).status, 403);
  assert.equal((await change({ ...replace, slug: "first" }, a.cookie)).status, 400);
  assert.equal((await change({ action: "replace", entryId }, a.cookie)).status, 400);
  assert.equal(await db.vibeVote.count({ where: { entryId } }), 1);

  const changed = await change(replace, a.cookie);
  assert.equal(changed.status, 201);
  const [other, next] = (await changed.json()).entries;
  assert.equal(other.votes, 1);
  assert.equal(next.slug, "third");
  assert.notEqual(next.entryId, entryId);
  assert.equal(next.votes, 0);
  assert.equal(await db.vibeVote.count({ where: { entryId } }), 0);
  assert.equal((await vote("third", b.cookie)).status, 201);
  assert.equal((await change(withdraw, a.cookie)).status, 409);
  assert.equal((await change({ ...withdraw, entryId: next.entryId }, a.cookie)).status, 201);
  assert.equal(await db.vibeEntry.count({ where: { ownerId: a.id } }), 0);
  assert.equal(await db.vibeVote.count(), 1);
  const reentered = await (await enter("first", a.cookie)).json();
  assert.equal(reentered.entries[1].votes, 0);
  assert.equal((await change(withdraw, a.cookie)).status, 409);
  assert.equal(await db.vote.count({ where: { projectId: original.id } }), 1);
});

test("only distinct external projects with substantive comments count", () => {
  const post = (slug: string, body: string, makerId = "other", coOwners: { id: string }[] = []) =>
    ({ body, project: { slug, makerId, coOwners } });
  const long = "I tried uploading a large photo and the preview never appeared.";
  assert.deepEqual([...reviewedProjects("me", [
    post("self", long, "me"), post("shared", long, "other", [{ id: "me" }]),
    post("short", "nice!"), post("a", long), post("b", long+"!"),
    post("a", "The retry control was hidden when I opened the page on mobile."),
  ])], ["a"]);
});
