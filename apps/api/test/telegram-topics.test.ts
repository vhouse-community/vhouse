import "reflect-metadata";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import https from "node:https";
import { Readable } from "node:stream";
import { test } from "node:test";
import { Database } from "../src/database";
import { IntegrationsService, queueContent, queueGroup, queuePost, queuePublishedArticle, queuePublishedTool, queueRelease, queueSetup } from "../src/integrations";
import { parseReleaseLog } from "../src/release-notes";
import { startTestApp } from "./test-app";

test("Telegram group topics", { timeout: 120_000 }, async (t) => {
  process.env.INTEGRATION_ENCRYPTION_KEY = "a".repeat(64);
  const calls: Array<{ method: string; body: string }> = [];
  let chat: Record<string, unknown> = { type: "supergroup", is_forum: true, title: "Test" };
  let nextId = 100;
  let failTopicAfter = Infinity;
  let alreadyClosed = false;
  t.mock.method(https, "request", ((url: URL, _options: unknown, callback: (response: unknown) => void) => {
    const outgoing = new EventEmitter() as EventEmitter & { end(data: Buffer): void };
    outgoing.end = (data) => {
      const method = url.pathname.split("/").pop()!;
      calls.push({ method, body: data.toString("utf8") });
      let result: unknown = { message_id: ++nextId };
      if (method === "getMe") result = { id: 1 };
      if (method === "getChat") result = chat;
      if (method === "getChatMember") result = { status: "administrator", can_manage_topics: true };
      if (method === "createForumTopic") result = { message_thread_id: ++nextId };
      const unchanged = method === "closeForumTopic" && alreadyClosed;
      const ok = !unchanged && (method !== "createForumTopic" || failTopicAfter-- > 0);
      const response = ok ? { ok, result } : { ok, description: unchanged ? "Bad Request: TOPIC_NOT_MODIFIED" : "error" };
      callback(Object.assign(Readable.from([Buffer.from(JSON.stringify(response))]), { statusCode: ok ? 200 : unchanged ? 400 : 500 }));
    };
    return outgoing;
  }) as unknown as typeof https.request);

  const { app } = await startTestApp(t);
  const db = app.get(Database);
  const service = app.get(IntegrationsService);
  service.onModuleDestroy();
  const deliver = () => (service as unknown as { processBatch(): Promise<void> }).processBatch();
  const count = (method: string) => calls.filter((call) => call.method === method).length;

  const maker = await db.user.create({ data: { handle: "topic-maker", name: "Maker", email: "maker@example.com", passwordHash: "x" } as never });
  const post = (title: string, extra = {}) => db.post.create({ data: { kind: "discussion", title, body: "متن بلند ".repeat(200), makerId: maker.id, ...extra } });
  const group = await db.communityGroup.create({ data: { slug: "old-group", name: "Old group", description: "A group", ownerId: maker.id } });
  const oldPost = await post("Old <post>");
  await post("Hidden", { hidden: true });
  await post("Members", { groupId: group.id });
  const tool = { tagline: "Tool", description: "Tool", website: "https://example.com", category: "code", pricing: "free", status: "approved" };
  await db.tool.create({ data: { ...tool, slug: "community-tool", name: "Community" } });
  await db.tool.create({ data: { ...tool, slug: "imported", name: "Imported", source: "taaft", sourceId: "1" } });

  const created = await service.createTelegram({ name: "Group", target: "-1001234567890", botToken: "123456:abcdefghijklmnopqrstuvwxyz", topics: { "project.created": 7 } });
  const row = () => db.integrationDestination.findUniqueOrThrow({ where: { id: created.id } });
  const topics = async () => (await row()).topics as Record<string, number>;

  await t.test("rejects channels and groups without topics", async () => {
    const forum = chat;
    for (chat of [{ type: "channel" }, { type: "supergroup" }]) {
      await assert.rejects(service.updateTelegram(created.id, { enabled: true }), /Topics/);
    }
    chat = forum;
    assert.equal((await row()).enabled, false);
  });

  await t.test("creates each missing topic once, also after a partial failure", async () => {
    failTopicAfter = 3;
    await assert.rejects(service.updateTelegram(created.id, { enabled: true }));
    assert.equal(Object.keys(await topics()).length, 4);
    assert.equal((await row()).enabled, false);
    failTopicAfter = Infinity;
    await service.updateTelegram(created.id, { enabled: true });
    const saved = await topics();
    assert.equal(saved["project.created"], 7);
    assert.equal(new Set(Object.values(saved)).size, 10);
    assert.equal(count("createForumTopic"), 10);
    const closed = calls.filter(({ method }) => method === "closeForumTopic").map(({ body }) => JSON.parse(body).message_thread_id);
    assert.deepEqual(closed.sort(), Object.values(saved).sort());
    alreadyClosed = true;
    await service.prepareTopics(created.id);
    assert.equal((await row()).enabled, true);
  });

  await t.test("enabling sends nothing old, and existing content is queued only once", async () => {
    assert.equal(await db.integrationDelivery.count(), 0);
    assert.deepEqual(await service.backfill(created.id), { queued: 3 });
    const queued = await db.integrationDelivery.findMany({ select: { event: true }, orderBy: { event: "asc" } });
    assert.deepEqual(queued.map(({ event }) => event), ["group.created", "post.discussion", "tool.published"]);
    await assert.rejects(service.backfill(created.id), /یک بار/);
  });

  await t.test("sends a short linked message to the matching topic", async () => {
    for (let i = 0; i < 3; i++) await deliver();
    assert.equal(await db.integrationDelivery.count({ where: { status: "sent" } }), 3);
    const sent = calls.filter(({ method }) => method === "sendMessage").map(({ body }) => JSON.parse(body));
    const message = sent.find(({ text }) => text.includes(oldPost.id));
    assert.equal(message.message_thread_id, (await topics())["post.discussion"]);
    assert.match(message.text, /Old &lt;post&gt;/);
    assert.ok(message.text.includes(`href="https://vhouse.org/community/posts/${oldPost.id}"`));
    assert.ok(message.text.length < 400);
  });

  await t.test("queues new content under its own event and skips private posts", async () => {
    await db.integrationDelivery.deleteMany();
    await queuePost(db, await post("Help", { kind: "help" }));
    await queuePost(db, await post("Hidden", { hidden: true }));
    await queuePost(db, await post("Members", { groupId: group.id }));
    await queueGroup(db, group);
    await queueSetup(db, { id: "s1", title: "Setup", summary: "Summary" });
    await queuePublishedTool(db, { id: "t1", status: "approved", slug: "t", name: "T", tagline: "T" });
    for (const kind of ["blog", "guide"]) {
      await queuePublishedArticle(db, { id: kind, kind, published: true, slug: kind, title: kind, summary: kind });
    }
    const events = (await db.integrationDelivery.findMany({ select: { event: true } })).map(({ event }) => event).sort();
    assert.deepEqual(events, ["article.published", "group.created", "post.help", "setup.created", "story.published", "tool.published"]);
  });

  await t.test("sends one image with the caption and topic", async () => {
    await db.integrationDelivery.deleteMany();
    const article = await db.article.create({ data: {
      slug: "with-cover", title: "Cover", summary: "Summary", body: "Body", kind: "blog", published: true, authorId: maker.id,
      cover: { create: { mimeType: "image/webp", data: Buffer.from("image") } },
    } });
    await queuePublishedArticle(db, article);
    await deliver();
    const photo = calls.find(({ method }) => method === "sendPhoto");
    assert.ok(photo);
    assert.ok(photo.body.includes(String((await topics())["article.published"])));
    assert.ok(photo.body.includes("/blog/with-cover"));
  });

  await t.test("uses the project's screenshot, not its logo, and edits sent messages in place", async () => {
    await db.integrationDelivery.deleteMany();
    const image = (position: number, kind: string | null, data: string) => ({ position, kind, mimeType: "image/webp", data: Buffer.from(data) });
    const project = await db.project.create({ data: {
      slug: "with-logo", name: "Logo", tagline: "Tagline", description: "D", category: "ai", stage: "live", website: "", tags: [], art: "code",
      makerId: maker.id, images: { create: [image(0, "icon", "LOGO"), image(1, "cover", "COVER"), image(2, null, "PLAIN"), image(3, "web", "SCREEN")] },
    } as never });
    await queueContent(db, "project.created", project.id, { slug: project.slug, name: project.name, tagline: project.tagline });
    calls.length = 0;
    await deliver();
    const photo = calls.find(({ method }) => method === "sendPhoto");
    assert.ok(photo?.body.includes("SCREEN"));
    const before = await db.integrationDelivery.findFirstOrThrow();

    await db.projectImage.deleteMany({ where: { projectId: project.id, kind: "web" } });
    assert.deepEqual(await service.refreshSent(created.id), { queued: 1 });
    calls.length = 0;
    await deliver();
    assert.deepEqual(calls.map(({ method }) => method), ["editMessageMedia"]);
    assert.ok(calls[0].body.includes("PLAIN") && calls[0].body.includes(before.externalId!));
    const after = await db.integrationDelivery.findFirstOrThrow();
    assert.deepEqual([after.status, after.externalId, after.sentAt], ["sent", before.externalId, before.sentAt]);

    await db.project.delete({ where: { id: project.id } });
    await service.refreshSent(created.id);
    calls.length = 0;
    await deliver();
    assert.equal(calls.length, 0);
    assert.equal((await db.integrationDelivery.findFirstOrThrow()).status, "sent");
  });

  await t.test("announces a release once with each change and its people", async () => {
    await db.integrationDelivery.deleteMany();
    const [previousId, id] = ["a".repeat(40), "b".repeat(40)];
    const commit = (sha: string, author: string, message: string) => `${sha.repeat(40)}\x1f${author}\x1f${message}\n\x1e\n`;
    const changes = parseReleaseLog([
      commit("1", "Sara", "Sidebar (#14)\n\nTelegram: feature | منوی <جدید> | توضیح\nCo-authored-by: Reza <r@example.com>\nCo-authored-by: Claude <noreply@anthropic.com>"),
      commit("2", "Nima", "fix(web): Broken link (#15)"),
      commit("3", "Nima", "chore: bump"),
      commit("4", "Nima", "Internal work\n\nTelegram: skip"),
    ].join(""));
    for (let i = 0; i < 2; i++) await queueRelease(db, { id, previousId, changes });
    assert.equal(await db.integrationDelivery.count(), 1);
    calls.length = 0;
    await deliver();
    const message = JSON.parse(calls[0].body);
    assert.equal(message.message_thread_id, (await topics())["release.deployed"]);
    assert.match(message.text, /وی‌هاوس آپدیت شد<\/b> · ۲ تغییر/);
    assert.match(message.text, /✨ <b>منوی &lt;جدید&gt;<\/b>\nتوضیح\n👤 Sara، Reza\n/);
    assert.match(message.text, /🐞 <b>Broken link<\/b>\n👤 Nima\n/);
    assert.doesNotMatch(message.text, /Claude|bump|Internal/);
    assert.ok(message.text.includes(`/compare/${previousId}...${id}`));
  });

  await t.test("a new group forgets old topics, deliveries and backfill", async () => {
    await service.updateTelegram(created.id, { enabled: false });
    await service.updateTelegram(created.id, { target: "-1009999999999" });
    const saved = await row();
    assert.deepEqual([saved.topics, saved.backfilledEvents, saved.enabled], [{}, [], false]);
    assert.equal(await db.integrationDelivery.count(), 0);
  });
});
