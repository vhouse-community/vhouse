import { encryptSecret, decryptSecret } from "./secrets";
import { Agent, request } from "node:https";
import {
  BadRequestException,
  BadGatewayException,
  GatewayTimeoutException,
  ConflictException,
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Injectable,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  Param,
  Patch,
  Post,
  Req,
  ServiceUnavailableException,
} from "@nestjs/common";
import type { PostKind, Prisma } from "./generated/prisma/client";
import type { Request } from "express";
import { z } from "zod";
import { Database } from "./database";
import { RbacService } from "./rbac";
import { formatReleaseMessage, releaseChanges, type ReleaseChange } from "./release-notes";
import { read } from "./validation";

const TELEGRAM_PROVIDER = "telegram";
/** Each kind of content has its own forum topic. `path` is the public page and `topic` names an automatically created topic. */
const contentTypes = {
  "project.created": { path: "projects", topic: "🚀 پروژه‌ها" },
  "article.published": { path: "blog", topic: "📝 بلاگ" },
  "story.published": { path: "stories", topic: "📚 داستان‌ها و راهنماها" },
  "tool.published": { path: "tools", topic: "🧰 ابزارها" },
  "setup.created": { path: "setups", topic: "⚙️ ستاپ‌ها" },
  "post.discussion": { path: "community/posts", topic: "💬 گفتگوها" },
  "post.help": { path: "community/posts", topic: "🙋 درخواست کمک" },
  "post.update": { path: "community/posts", topic: "📈 پیشرفت پروژه‌ها" },
  "group.created": { path: "groups", topic: "👥 گروه‌ها" },
  "release.deployed": { path: "", topic: "🛠 آپدیت‌های وی‌هاوس" },
} as const;
type ContentEvent = keyof typeof contentTypes;
const contentEvents = Object.keys(contentTypes) as [ContentEvent, ...ContentEvent[]];
const eventSchema = z.enum(contentEvents);
const subscriptions = z.array(eventSchema).min(1).max(contentEvents.length)
  .transform((events) => [...new Set(events)]);
const topicId = z.number().int().positive().max(2_147_483_647);
const topicIds = z.partialRecord(eventSchema, topicId);
type TopicIds = z.infer<typeof topicIds>;
const postKinds = { "post.discussion": "discussion", "post.help": "help", "post.update": "update" } as const;
const MAX_DELIVERY_ATTEMPTS = 8;
// Group messages stay short; the link opens the full page.
const MAX_NAME = 100;
const MAX_TAGLINE = 160;

const telegramToken = z.string().trim().min(20).max(200).regex(/^\d+:[A-Za-z0-9_-]+$/, "توکن ربات تلگرام معتبر نیست.");
const telegramTarget = z.string().trim().min(1).max(100).refine(
  (value) => /^-?\d{5,20}$/.test(value) || /^@[A-Za-z0-9_]{5,32}$/.test(value),
  "شناسه گروه را به شکل عددی یا @username وارد کنید.",
);

const createTelegramSchema = z.object({
  name: z.string().trim().min(2).max(80),
  target: telegramTarget,
  botToken: telegramToken,
  events: subscriptions.default([...contentEvents]),
  topics: topicIds.default({}),
});

const updateTelegramSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  target: telegramTarget.optional(),
  botToken: telegramToken.optional(),
  enabled: z.boolean().optional(),
  events: subscriptions.optional(),
  topics: topicIds.optional(),
}).refine((value) => Object.values(value).some((item) => item !== undefined), {
  error: "حداقل یک فیلد برای ویرایش اتصال وارد کنید.",
});

type IntegrationDb = Pick<Prisma.TransactionClient, "integrationDestination" | "integrationDelivery" | "project" | "tool" | "article" | "setup" | "post" | "communityGroup" | "release">;

interface ContentPayload {
  slug: string;
  name: string;
  tagline: string;
}

function configuredEvents(value: Prisma.JsonValue): ContentEvent[] {
  return Array.isArray(value) ? contentEvents.filter((event) => value.includes(event)) : [];
}

function configuredTopics(value: Prisma.JsonValue): TopicIds {
  const parsed = topicIds.safeParse(value);
  return parsed.success ? parsed.data : {};
}

export async function queueContent(db: IntegrationDb, event: ContentEvent, entityId: string, payload: ContentPayload) {
  const destinations = await db.integrationDestination.findMany({
    where: { provider: TELEGRAM_PROVIDER, enabled: true },
    select: { id: true, events: true },
  });
  for (const { id, events } of destinations) {
    if (!configuredEvents(events).includes(event)) continue;
    await db.integrationDelivery.upsert({
      where: { integrationId_event_entityId: { integrationId: id, event, entityId } },
      create: { integrationId: id, event, entityId, payload: { ...payload } },
      update: {},
    });
  }
}

export async function queuePublishedTool(db: IntegrationDb, tool: {
  id: string; status: string; slug: string; name: string; tagline: string;
}) {
  if (tool.status !== "approved") return;
  const { id, slug, name, tagline } = tool;
  await queueContent(db, "tool.published", id, { slug, name, tagline });
}

export async function queuePublishedArticle(db: IntegrationDb, article: {
  id: string; kind: string; published: boolean; slug: string; title: string; summary: string;
}) {
  if (!article.published) return;
  await queueContent(db, article.kind === "blog" ? "article.published" : "story.published", article.id, {
    slug: article.slug, name: article.title, tagline: article.summary,
  });
}

export async function queueSetup(db: IntegrationDb, setup: { id: string; title: string; summary: string }) {
  await queueContent(db, "setup.created", setup.id, { slug: setup.id, name: setup.title, tagline: setup.summary });
}

/** Hidden posts and posts inside a member group stay on the site. */
export async function queuePost(db: IntegrationDb, post: {
  id: string; kind: PostKind; title: string; body: string; hidden: boolean; groupId: string | null;
}) {
  if (post.hidden || post.groupId) return;
  await queueContent(db, `post.${post.kind}`, post.id, {
    slug: post.id, name: post.title, tagline: clip(post.body, MAX_TAGLINE),
  });
}

export async function queueGroup(db: IntegrationDb, group: { id: string; slug: string; name: string; description: string }) {
  await queueContent(db, "group.created", group.id, {
    slug: group.slug, name: group.name, tagline: clip(group.description, MAX_TAGLINE),
  });
}

/** Save a production release and queue its announcement. Repeating it changes nothing. */
export async function queueRelease(db: IntegrationDb, release: { id: string; previousId: string | null; changes: ReleaseChange[] }) {
  await db.release.upsert({ where: { id: release.id }, create: release, update: {} });
  await queueContent(db, "release.deployed", release.id, releasePayload(release.id, release.changes));
}

function releasePayload(id: string, changes: ReleaseChange[]): ContentPayload {
  return { slug: id, name: changes[0]?.title ?? id.slice(0, 7), tagline: "" };
}

/** Content that already existed before the integration, oldest first. */
async function loadHistory(db: IntegrationDb, event: ContentEvent): Promise<Array<{ id: string } & ContentPayload>> {
  const orderBy = { createdAt: "asc" } as const;
  switch (event) {
    case "project.created":
      return db.project.findMany({ orderBy, select: { id: true, slug: true, name: true, tagline: true } });
    case "tool.published":
      // The imported directory holds thousands of tools and never notifies Telegram.
      return db.tool.findMany({
        where: { status: "approved", source: "community" }, orderBy, select: { id: true, slug: true, name: true, tagline: true },
      });
    case "article.published":
    case "story.published": {
      const rows = await db.article.findMany({
        where: { published: true, kind: event === "article.published" ? "blog" : { not: "blog" } },
        orderBy, select: { id: true, slug: true, title: true, summary: true },
      });
      return rows.map((row) => ({ id: row.id, slug: row.slug, name: row.title, tagline: row.summary }));
    }
    case "setup.created": {
      const rows = await db.setup.findMany({ orderBy, select: { id: true, title: true, summary: true } });
      return rows.map((row) => ({ id: row.id, slug: row.id, name: row.title, tagline: row.summary }));
    }
    case "group.created": {
      const rows = await db.communityGroup.findMany({ orderBy, select: { id: true, slug: true, name: true, description: true } });
      return rows.map((row) => ({ id: row.id, slug: row.slug, name: row.name, tagline: clip(row.description, MAX_TAGLINE) }));
    }
    case "release.deployed": {
      const rows = await db.release.findMany({ orderBy });
      return rows.map((row) => ({ id: row.id, ...releasePayload(row.id, releaseChanges.parse(row.changes)) }));
    }
    case "post.discussion":
    case "post.help":
    case "post.update": {
      const rows = await db.post.findMany({
        where: { kind: postKinds[event], hidden: false, groupId: null }, orderBy, select: { id: true, title: true, body: true },
      });
      return rows.map((row) => ({ id: row.id, slug: row.id, name: row.title, tagline: clip(row.body, MAX_TAGLINE) }));
    }
  }
}

@Injectable()
export class IntegrationsService implements OnModuleInit, OnModuleDestroy {
  private timer: NodeJS.Timeout | undefined;
  private processing = false;

  constructor(@Inject(Database) private readonly db: Database) {}

  onModuleInit() {
    // Keep a conservative pace for Telegram's limit of 20 messages per minute in a group.
    this.timer = setInterval(() => void this.processBatch(), 3_500);
    this.timer.unref();
    void this.processBatch();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async list() {
    const integrations = await this.db.integrationDestination.findMany({
      where: { provider: TELEGRAM_PROVIDER },
      orderBy: { createdAt: "desc" },
      include: {
        deliveries: {
          orderBy: { createdAt: "desc" },
          take: 30,
          select: { id: true, event: true, entityId: true, payload: true, status: true, attempts: true, lastError: true, sentAt: true, createdAt: true },
        },
      },
    });
    return Promise.all(integrations.map(async (integration) => {
      const [queued, sending, sent, failed] = await Promise.all([
        this.db.integrationDelivery.count({ where: { integrationId: integration.id, status: "queued" } }),
        this.db.integrationDelivery.count({ where: { integrationId: integration.id, status: "sending" } }),
        this.db.integrationDelivery.count({ where: { integrationId: integration.id, status: "sent" } }),
        this.db.integrationDelivery.count({ where: { integrationId: integration.id, status: "failed" } }),
      ]);
      return {
        id: integration.id,
        provider: integration.provider,
        name: integration.name,
        target: integration.target,
        enabled: integration.enabled,
        hasToken: Boolean(integration.encryptedSecret),
        events: configuredEvents(integration.events),
        topics: configuredTopics(integration.topics),
        backfilledEvents: configuredEvents(integration.backfilledEvents),
        createdAt: integration.createdAt,
        updatedAt: integration.updatedAt,
        counts: { queued, sending, sent, failed },
        deliveries: integration.deliveries.map((delivery) => ({
          ...delivery,
          projectName: typeof delivery.payload === "object" && delivery.payload !== null && "name" in delivery.payload
            ? String(delivery.payload.name)
            : delivery.entityId,
        })),
      };
    }));
  }

  async createTelegram(rawInput: unknown) {
    const input = read(createTelegramSchema, rawInput);
    const created = await this.db.integrationDestination.create({
      data: {
        provider: TELEGRAM_PROVIDER,
        name: input.name,
        target: input.target,
        encryptedSecret: encryptSecret(input.botToken),
        events: input.events,
        topics: input.topics,
        enabled: false,
      },
    });
    return { id: created.id, name: created.name, target: created.target, enabled: created.enabled, hasToken: true };
  }

  async updateTelegram(id: string, rawInput: unknown) {
    const input = read(updateTelegramSchema, rawInput);
    const existing = await this.getTelegram(id);
    const target = input.target ?? existing.target;
    const secret = input.botToken ? encryptSecret(input.botToken) : existing.encryptedSecret;
    const secretChanged = input.botToken !== undefined;
    const targetChanged = target !== existing.target;
    const enabled = input.enabled ?? existing.enabled;

    // Topic IDs belong to one group, so a new group starts with only the IDs sent with it.
    const topics = input.topics ?? (targetChanged ? {} : configuredTopics(existing.topics));
    const events = input.events ?? configuredEvents(existing.events);

    if (enabled && (!existing.enabled || secretChanged || targetChanged)) {
      await verifyTelegram(target, decryptSecret(secret));
    }

    const saved = await this.db.$transaction(async (tx) => {
      const updated = await tx.integrationDestination.update({
        where: { id, updatedAt: existing.updatedAt },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(secretChanged ? { encryptedSecret: secret } : {}),
          target, topics, events,
          enabled: enabled && existing.enabled,
          ...(targetChanged ? { backfilledEvents: [] } : {}),
        },
      });
      await tx.integrationDelivery.deleteMany({
        where: targetChanged
          ? { integrationId: id }
          : { integrationId: id, event: { notIn: events }, status: { in: ["queued", "failed"] } },
      });
      return updated;
    }).catch(rethrowConflict);

    if (enabled) {
      await this.prepareTopics(id);
      if (!existing.enabled) await this.db.integrationDestination.update({ where: { id }, data: { enabled: true } });
    }
    return { id, name: saved.name, target: saved.target, enabled, hasToken: true };
  }

  /**
   * Create a forum topic for each selected event without one, saving each ID immediately so a retry never duplicates it.
   * Then close every topic, so members chat in General and only the bot and topic admins post here.
   */
  async prepareTopics(id: string) {
    const integration = await this.getTelegram(id);
    const topics = configuredTopics(integration.topics);
    const missing = configuredEvents(integration.events).filter((event) => !topics[event]);
    const token = decryptSecret(integration.encryptedSecret);
    await verifyTelegram(integration.target, token, true);
    for (const event of missing) {
      const topic = await telegramRequest(token, "createForumTopic", {
        chat_id: integration.target, name: contentTypes[event].topic,
      });
      topics[event] = topicId.parse(topic.message_thread_id);
      await this.db.integrationDestination.update({ where: { id }, data: { topics } });
    }
    for (const topic of new Set(Object.values(topics))) {
      await telegramRequest(token, "closeForumTopic", { chat_id: integration.target, message_thread_id: topic });
    }
    return { created: missing.length, topics };
  }

  async verify(id: string) {
    const integration = await this.getTelegram(id);
    const result = await verifyTelegram(integration.target, decryptSecret(integration.encryptedSecret));
    return { ok: true, chat: result.title ?? result.username ?? integration.target, type: result.type };
  }

  /** Queue the content that already exists, once for each event. Later content is queued as it is published. */
  async backfill(id: string) {
    const integration = await this.getTelegram(id);
    if (!integration.enabled) throw new BadRequestException("اول ارسال به گروه را فعال کنید.");
    const done = configuredEvents(integration.backfilledEvents);
    const pending = configuredEvents(integration.events).filter((event) => !done.includes(event));
    if (!pending.length) throw new BadRequestException("محتوای قبلی یک بار ارسال شده است. از این به بعد فقط محتوای جدید ارسال می‌شود.");
    const queued = await this.db.$transaction(async (tx) => {
      await tx.integrationDestination.update({
        where: { id, updatedAt: integration.updatedAt },
        data: { backfilledEvents: [...done, ...pending] },
      });
      const start = Date.now();
      let count = 0;
      for (const event of pending) {
        const existing = await tx.integrationDelivery.findMany({ where: { integrationId: id, event }, select: { entityId: true } });
        const known = new Set(existing.map(({ entityId }) => entityId));
        const rows = (await loadHistory(tx, event)).filter((row) => !known.has(row.id));
        await tx.integrationDelivery.createMany({
          // Increasing timestamps keep the queue in the order of the content.
          data: rows.map(({ id: entityId, ...payload }) => ({
            integrationId: id, event, entityId, payload: { ...payload }, createdAt: new Date(start + count++),
          })),
        });
      }
      return count;
    }, { timeout: 60_000 }).catch(rethrowConflict);
    return { queued };
  }

  async retryFailed(id: string) {
    await this.getTelegram(id);
    const result = await this.db.integrationDelivery.updateMany({
      where: { integrationId: id, status: "failed" },
      data: { status: "queued", attempts: 0, lastError: null, nextAttemptAt: new Date() },
    });
    return { queued: result.count };
  }

  /** Queue an in-place edit of every sent message, so it shows the current text and image. */
  async refreshSent(id: string) {
    const integration = await this.getTelegram(id);
    if (!integration.enabled) throw new BadRequestException("اول ارسال به گروه را فعال کنید.");
    const result = await this.db.integrationDelivery.updateMany({
      where: { integrationId: id, status: "sent", externalId: { not: null }, event: { in: configuredEvents(integration.events) } },
      data: { status: "queued", attempts: 0, lastError: null, nextAttemptAt: new Date() },
    });
    return { queued: result.count };
  }

  async remove(id: string) {
    await this.getTelegram(id);
    await this.db.integrationDestination.delete({ where: { id } });
    return { id, deleted: true };
  }

  private getTelegram(id: string) {
    return this.db.integrationDestination.findFirst({ where: { id, provider: TELEGRAM_PROVIDER } }).then((row) => {
      if (!row) throw new NotFoundException("اتصال تلگرام پیدا نشد.");
      return row;
    });
  }

  /** Load the current content, or null when it is gone or no longer public. */
  private async loadContent(event: ContentEvent, id: string): Promise<{ data: ContentPayload; image?: TelegramImage | null; text?: string } | null> {
    const image = { select: { data: true, mimeType: true } } as const;
    switch (event) {
      case "project.created": {
        const project = await this.db.project.findUnique({
          where: { id },
          select: {
            slug: true, name: true, tagline: true,
            images: { orderBy: [{ position: "asc" }, { id: "asc" }], select: { id: true, kind: true } },
          },
        });
        if (!project) return null;
        const screen = projectScreen(project.images);
        return { data: project, image: screen && await this.db.projectImage.findUnique({ where: { id: screen.id }, ...image }) };
      }
      case "tool.published": {
        const tool = await this.db.tool.findUnique({
          where: { id, status: "approved" }, select: { slug: true, name: true, tagline: true, cover: image },
        });
        return tool && { data: tool, image: tool.cover };
      }
      case "article.published":
      case "story.published": {
        const article = await this.db.article.findUnique({
          where: { id, published: true, kind: event === "article.published" ? "blog" : { not: "blog" } },
          select: { slug: true, title: true, summary: true, cover: image },
        });
        return article && { data: { slug: article.slug, name: article.title, tagline: article.summary }, image: article.cover };
      }
      case "setup.created": {
        const setup = await this.db.setup.findUnique({ where: { id }, select: { title: true, summary: true } });
        return setup && { data: { slug: id, name: setup.title, tagline: setup.summary } };
      }
      case "group.created": {
        const group = await this.db.communityGroup.findUnique({ where: { id }, select: { slug: true, name: true, description: true } });
        return group && { data: { slug: group.slug, name: group.name, tagline: group.description } };
      }
      case "release.deployed": {
        const release = await this.db.release.findUnique({ where: { id } });
        const changes = releaseChanges.parse(release?.changes ?? []);
        if (!release || !changes.length) return null;
        return { data: releasePayload(id, changes), text: formatReleaseMessage(release, changes, { clip, escapeHtml }) };
      }
      case "post.discussion":
      case "post.help":
      case "post.update": {
        const post = await this.db.post.findUnique({ where: { id, hidden: false, groupId: null }, select: { title: true, body: true } });
        return post && { data: { slug: id, name: post.title, tagline: post.body } };
      }
    }
  }

  private async processBatch() {
    if (this.processing) return;
    this.processing = true;
    try {
      for (let index = 0; index < 1; index += 1) {
        const now = new Date();
        const candidate = await this.db.integrationDelivery.findFirst({
          where: {
            attempts: { lt: MAX_DELIVERY_ATTEMPTS },
            integration: { is: { provider: TELEGRAM_PROVIDER, enabled: true } },
            OR: [
              { status: "queued", nextAttemptAt: { lte: now } },
              { status: "failed", nextAttemptAt: { lte: now } },
              { status: "sending", updatedAt: { lt: new Date(now.getTime() - 5 * 60_000) } },
            ],
          },
          orderBy: { createdAt: "asc" },
          include: { integration: true },
        });
        if (!candidate) break;
        const event = eventSchema.parse(candidate.event);
        if (!configuredEvents(candidate.integration.events).includes(event)) {
          await this.db.integrationDelivery.deleteMany({
            where: { id: candidate.id, status: candidate.status, updatedAt: candidate.updatedAt },
          });
          continue;
        }
        const claimed = await this.db.integrationDelivery.updateMany({
          where: {
            id: candidate.id, status: candidate.status, attempts: candidate.attempts,
            integration: { is: { enabled: true, updatedAt: candidate.integration.updatedAt } },
          },
          data: { status: "sending", attempts: { increment: 1 }, lastError: null },
        });
        if (!claimed.count) continue;

        try {
          const token = decryptSecret(candidate.integration.encryptedSecret);
          const content = await this.loadContent(event, candidate.entityId);
          // A saved message ID means this delivery edits that message instead of posting again.
          const sentId = Number(candidate.externalId?.split(",")[0]);
          if (!content && sentId) {
            await this.db.integrationDelivery.updateMany({
              where: { id: candidate.id, status: "sending", attempts: candidate.attempts + 1 }, data: { status: "sent" },
            });
            continue;
          }
          if (!content) {
            await this.db.integrationDelivery.deleteMany({
              where: { id: candidate.id, status: "sending", attempts: candidate.attempts + 1 },
            });
            continue;
          }
          const topic = configuredTopics(candidate.integration.topics)[event];
          if (!topic) throw new BadRequestException("برای این نوع محتوا تاپیکی تنظیم نشده است.");
          const text = content.text ?? formatContentMessage(event, content.data);
          if (sentId) await editTelegramContent(token, candidate.integration.target, sentId, text, content.image);
          const messageId = sentId || await sendTelegramContent(token, candidate.integration.target, topic, text, content.image);
          await this.db.integrationDelivery.updateMany({
            where: { id: candidate.id, status: "sending", attempts: candidate.attempts + 1 },
            data: { status: "sent", externalId: String(messageId), sentAt: candidate.sentAt ?? new Date(), lastError: null },
          });
        } catch (error) {
          const message = error instanceof Error ? error.message : "خطای نامشخص در ارسال پیام.";
          const delayMs = Math.min(15 * 60_000, 10_000 * 2 ** Math.min(candidate.attempts, 7));
          await this.db.integrationDelivery.updateMany({
            where: { id: candidate.id, status: "sending", attempts: candidate.attempts + 1 },
            data: {
              status: "failed",
              lastError: message.slice(0, 500),
              nextAttemptAt: new Date(Date.now() + delayMs),
            },
          });
        }
      }
    } catch {
      // A transient database or network setup failure must not stop future queue ticks.
    } finally {
      this.processing = false;
    }
  }
}

function escapeHtml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function link(label: string, href: string) {
  return `<a href="${escapeHtml(href)}">${escapeHtml(label)}</a>`;
}

function telegramSiteOrigin() {
  const origin = new URL(process.env.APP_ORIGIN ?? "https://vhouse.org");
  return ["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname)
    ? "https://vhouse.org"
    : origin.origin;
}

function clip(value: string, limit: number) {
  const text = value.replace(/[\s\u0000-\u001F]+/g, " ").trim();
  const characters = [...text];
  return characters.length > limit ? `${characters.slice(0, limit - 1).join("").trimEnd()}…` : text;
}

function formatContentMessage(event: ContentEvent, content: ContentPayload) {
  const url = `${telegramSiteOrigin()}/${contentTypes[event].path}/${encodeURIComponent(content.slug)}`;
  return [
    `<b>${escapeHtml(clip(content.name, MAX_NAME))}</b>`,
    escapeHtml(clip(content.tagline, MAX_TAGLINE)),
    `🔗 ${link("مشاهده در وی‌هاوس", url)}`,
  ].filter(Boolean).join("\n\n");
}

function rethrowConflict(error: unknown): never {
  if (error && typeof error === "object" && "code" in error && (error.code === "P2025" || error.code === "P2002")) {
    throw new ConflictException("تنظیمات گروه تغییر کرده است. صفحه را تازه و دوباره تلاش کنید.");
  }
  throw error;
}

interface TelegramImage {
  data: Uint8Array;
  mimeType: string;
}

async function sendTelegramContent(
  token: string, target: string, topic: number, text: string, image?: TelegramImage | null,
) {
  if (!image) {
    return telegramMessageId(await telegramRequest(token, "sendMessage", {
      chat_id: target, message_thread_id: topic, text, parse_mode: "HTML", link_preview_options: { is_disabled: true },
    }));
  }
  const form = new FormData();
  form.set("chat_id", target);
  form.set("message_thread_id", String(topic));
  form.set("caption", text);
  form.set("parse_mode", "HTML");
  attachImage(form, "photo", image);
  return telegramMessageId(await telegramRequest(token, "sendPhoto", form));
}

async function editTelegramContent(
  token: string, target: string, messageId: number, text: string, image?: TelegramImage | null,
) {
  const message = { chat_id: target, message_id: messageId, parse_mode: "HTML" };
  if (image) {
    const form = new FormData();
    form.set("chat_id", target);
    form.set("message_id", String(messageId));
    form.set("media", JSON.stringify({ type: "photo", media: "attach://photo", caption: text, parse_mode: "HTML" }));
    attachImage(form, "photo", image);
    await telegramRequest(token, "editMessageMedia", form);
    return;
  }
  try {
    await telegramRequest(token, "editMessageText", { ...message, text, link_preview_options: { is_disabled: true } });
  } catch (error) {
    if (!(error instanceof BadRequestException)) throw error;
    // The message still has a photo, so its text is a caption.
    await telegramRequest(token, "editMessageCaption", { ...message, caption: text });
  }
}

const screenOrder: Record<string, number> = { web: 0, mobile: 0, tablet: 1, cover: 2 };

/** The image that leads the project card on the site: app screens first, cover artwork last, never the logo. */
function projectScreen<T extends { kind: string | null }>(images: T[]): T | undefined {
  const order = (image: T) => screenOrder[image.kind ?? ""] ?? 1;
  return images.filter(({ kind }) => kind !== "icon").sort((a, b) => order(a) - order(b))[0];
}

function attachImage(form: FormData, key: string, image: TelegramImage) {
  const extension = image.mimeType === "image/webp" ? "webp" : "jpg";
  form.set(key, new Blob([Buffer.from(image.data)], { type: image.mimeType }), `${key}.${extension}`);
}

function telegramMessageId(result: unknown) {
  const id = result && typeof result === "object" && "message_id" in result ? result.message_id : null;
  if (typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0) {
    throw new BadGatewayException("تلگرام شناسهٔ پیام ارسال‌شده را برنگرداند.");
  }
  return id;
}

let telegramAgent: Agent | undefined;

async function postToTelegram(url: URL, payload: Record<string, unknown> | FormData) {
  const proxy = process.env.TELEGRAM_HTTPS_PROXY;
  // Node 24 supports a separate proxy environment for this HTTPS agent.
  if (proxy && !telegramAgent) {
    const options = { keepAlive: true, proxyEnv: { HTTPS_PROXY: proxy } };
    telegramAgent = new Agent(options);
  }
  const multipart = payload instanceof FormData ? new globalThis.Request(url, { method: "POST", body: payload }) : null;
  const data = multipart ? Buffer.from(await multipart.arrayBuffer()) : Buffer.from(JSON.stringify(payload));
  const contentType = multipart?.headers.get("content-type") ?? "application/json";
  return new Promise<{ status: number; data: unknown }>((resolve, reject) => {
    const outgoing = request(url, {
      method: "POST",
      agent: telegramAgent,
      signal: AbortSignal.timeout(multipart ? 30_000 : 10_000),
      headers: { "content-type": contentType, "content-length": data.length },
    }, async (response) => {
      try {
        const chunks: Buffer[] = [];
        let length = 0;
        for await (const chunk of response) {
          length += chunk.length;
          if (length > 1_000_000) throw new Error("Telegram response too large");
          chunks.push(chunk);
        }
        const raw = Buffer.concat(chunks).toString("utf8");
        let data: unknown = null;
        try { data = JSON.parse(raw); } catch { /* The HTTP status still identifies an upstream failure. */ }
        resolve({ status: response.statusCode ?? 502, data });
      } catch (error) {
        reject(error);
      }
    });
    outgoing.on("error", reject);
    outgoing.end(data);
  });
}

async function telegramRequest<T = Record<string, unknown>>(token: string, method: string, payload: Record<string, unknown> | FormData = {}): Promise<T> {
  let response: Awaited<ReturnType<typeof postToTelegram>>;
  try {
    response = await postToTelegram(new URL(`https://api.telegram.org/bot${token}/${method}`), payload);
  } catch (error) {
    if (error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError")) {
      throw new GatewayTimeoutException("تلگرام در زمان تعیین‌شده پاسخ نداد. دسترسی شبکهٔ سرور به api.telegram.org را بررسی کنید.");
    }
    throw new BadGatewayException("سرور به Telegram Bot API دسترسی ندارد. اتصال شبکه یا پراکسی سرور را بررسی کنید.");
  }
  const body = response.data as { ok?: boolean; result?: T; description?: string } | null;
  // The topic is already closed, or the message already has this content.
  if (body?.description && /TOPIC_NOT_MODIFIED|message is not modified/.test(body.description)) return true as T;
  if (response.status !== 200 || !body?.ok || !body.result) {
    if (response.status === 401) throw new BadRequestException("توکن ربات در تلگرام معتبر نیست. توکن تازه را در تنظیمات گروه ذخیره کنید.");
    if (response.status === 403) throw new BadRequestException("تلگرام دسترسی ربات به مقصد را رد کرد. عضویت و مجوز ارسال ربات را بررسی کنید.");
    if (response.status === 400) throw new BadRequestException("تلگرام درخواست را رد کرد. شناسهٔ گروه، شناسهٔ تاپیک و مجوزهای ربات را بررسی کنید.");
    throw new BadGatewayException(`Telegram API پاسخ ${response.status} داد.`);
  }
  return body.result;
}

async function verifyTelegram(target: string, token: string, manageTopics = false) {
  const bot = await telegramRequest(token, "getMe");
  const chat = await telegramRequest(token, "getChat", { chat_id: target });
  if (chat.type !== "supergroup" || chat.is_forum !== true) {
    throw new BadRequestException("مقصد باید گروهی باشد که قابلیت Topics آن روشن است. کانال پشتیبانی نمی‌شود.");
  }
  const member = await telegramRequest(token, "getChatMember", { chat_id: target, user_id: bot.id });
  if (["left", "kicked"].includes(String(member.status)) ||
      member.status === "restricted" && (member.is_member !== true || member.can_send_messages !== true)) {
    throw new BadRequestException("ربات عضو این گروه نیست یا اجازهٔ ارسال پیام ندارد.");
  }
  if (manageTopics && member.status !== "creator" && !(member.status === "administrator" && member.can_manage_topics === true)) {
    throw new BadRequestException("برای ساخت و بستن تاپیک‌ها، ربات را ادمین گروه کنید و اجازهٔ Manage Topics بدهید.");
  }
  return chat;
}

@Controller("admin/integrations")
export class IntegrationsController {
  constructor(
    @Inject(IntegrationsService) private readonly integrations: IntegrationsService,
    @Inject(RbacService) private readonly rbac: RbacService,
  ) {}

  @Get()
  async list(@Req() req: Request) {
    await this.rbac.requireAdmin(req, "integrations.manage");
    return { data: await this.integrations.list() };
  }

  @Post("telegram")
  async createTelegram(@Body() body: unknown, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "integrations.manage");
    return this.integrations.createTelegram(body);
  }

  @Patch("telegram/:id")
  async updateTelegram(@Param("id") id: string, @Body() body: unknown, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "integrations.manage");
    return this.integrations.updateTelegram(id, body);
  }

  @Post("telegram/:id/verify")
  async verify(@Param("id") id: string, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "integrations.manage");
    return this.integrations.verify(id);
  }

  @Post("telegram/:id/topics")
  async createTopics(@Param("id") id: string, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "integrations.manage");
    return this.integrations.prepareTopics(id);
  }

  @Post("telegram/:id/backfill")
  async backfill(@Param("id") id: string, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "integrations.manage");
    return this.integrations.backfill(id);
  }

  @Post("telegram/:id/refresh-sent")
  async refreshSent(@Param("id") id: string, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "integrations.manage");
    return this.integrations.refreshSent(id);
  }

  @Post("telegram/:id/retry-failed")
  async retryFailed(@Param("id") id: string, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "integrations.manage");
    return this.integrations.retryFailed(id);
  }

  @Delete("telegram/:id")
  async remove(@Param("id") id: string, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "integrations.manage");
    return this.integrations.remove(id);
  }
}
