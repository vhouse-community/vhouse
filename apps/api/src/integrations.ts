import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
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
import type { Prisma } from "./generated/prisma/client";
import type { Request } from "express";
import { z } from "zod";
import { Database } from "./database";
import { RbacService } from "./rbac";
import { read } from "./validation";

const TELEGRAM_PROVIDER = "telegram";
const PROJECT_CREATED = "project.created";
const eventSchema = z.enum([PROJECT_CREATED, "tool.published", "article.published"]);
type ContentEvent = z.infer<typeof eventSchema>;
const subscriptions = z.array(eventSchema).min(1).max(eventSchema.options.length)
  .transform((events) => [...new Set(events)]);
const contentPaths = {
  "project.created": "projects",
  "tool.published": "tools",
  "article.published": "blog",
} satisfies Record<ContentEvent, string>;
const MAX_DELIVERY_ATTEMPTS = 8;
const SECRET_VERSION = "v1";
type DerivedKeySource = "auth-code-pepper" | "oauth-cookie-keys";

const telegramToken = z.string().trim().min(20).max(200).regex(/^\d+:[A-Za-z0-9_-]+$/, "توکن ربات تلگرام معتبر نیست.");
const telegramTarget = z.string().trim().min(1).max(100).refine(
  (value) => /^-?\d{5,20}$/.test(value) || /^@[A-Za-z0-9_]{5,32}$/.test(value),
  "شناسه کانال را به شکل عددی یا @username وارد کنید.",
);

const createTelegramSchema = z.object({
  name: z.string().trim().min(2).max(80),
  target: telegramTarget,
  botToken: telegramToken,
  events: subscriptions.default([PROJECT_CREATED]),
});

const updateTelegramSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  target: telegramTarget.optional(),
  botToken: telegramToken.optional(),
  enabled: z.boolean().optional(),
  events: subscriptions.optional(),
}).refine((value) => Object.values(value).some((item) => item !== undefined), {
  error: "حداقل یک فیلد برای ویرایش اتصال وارد کنید.",
});

type IntegrationDb = Pick<Prisma.TransactionClient, "integrationDestination" | "integrationDelivery" | "project" | "tool" | "article">;

interface ContentPayload {
  slug: string;
  name: string;
  tagline: string;
  description?: string;
  details?: Array<{ label: string; value: string }>;
}

function dedicatedEncryptionKey() {
  const value = process.env.INTEGRATION_ENCRYPTION_KEY ?? "";
  if (!value) return null;
  if (!/^[a-fA-F0-9]{64}$/.test(value)) {
    throw new ServiceUnavailableException("INTEGRATION_ENCRYPTION_KEY باید در تنظیمات سرور با یک کلید hex سی‌ودوبایتی تنظیم شود.");
  }
  return Buffer.from(value, "hex");
}

function derivedEncryptionKey(source?: DerivedKeySource) {
  const candidates: Array<[DerivedKeySource, string]> = [
    ["auth-code-pepper", process.env.AUTH_CODE_PEPPER ?? ""],
    ["oauth-cookie-keys", process.env.OAUTH_COOKIE_KEYS ?? ""],
  ];
  const selected = source
    ? candidates.find(([candidate]) => candidate === source)
    : candidates.find(([, value]) => Buffer.byteLength(value) >= 32);
  if (!selected || Buffer.byteLength(selected[1]) < 32) {
    throw new ServiceUnavailableException("برای رمزنگاری اتصال‌ها، یک کلید ثابت INTEGRATION_ENCRYPTION_KEY یا secret پایدار AUTH_CODE_PEPPER/OAUTH_COOKIE_KEYS تنظیم کنید.");
  }
  const [selectedSource, root] = selected;
  const key = Buffer.from(hkdfSync("sha256", root, "vhouse", `integration-encryption/${selectedSource}/v1`, 32));
  return { source: selectedSource, key };
}

function encryptionKeyForWrite() {
  const dedicated = dedicatedEncryptionKey();
  if (dedicated) return { version: SECRET_VERSION, key: dedicated };
  const derived = derivedEncryptionKey();
  return { version: `${SECRET_VERSION}-${derived.source}`, key: derived.key };
}

function encryptionKeyForRead(version: string) {
  if (version === SECRET_VERSION) {
    const dedicated = dedicatedEncryptionKey();
    if (!dedicated) throw new ServiceUnavailableException("INTEGRATION_ENCRYPTION_KEY لازم است تا اتصال ذخیره‌شده باز شود.");
    return dedicated;
  }
  if (version === `${SECRET_VERSION}-auth-code-pepper`) return derivedEncryptionKey("auth-code-pepper").key;
  if (version === `${SECRET_VERSION}-oauth-cookie-keys`) return derivedEncryptionKey("oauth-cookie-keys").key;
  throw new Error("Invalid encrypted secret version.");
}

function encryptSecret(secret: string) {
  const iv = randomBytes(12);
  const { version, key } = encryptionKeyForWrite();
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  return [version, iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), ciphertext.toString("base64url")].join(".");
}

function decryptSecret(value: string) {
  try {
    const [version, ivText, tagText, ciphertextText] = value.split(".");
    if (!version || !ivText || !tagText || !ciphertextText) throw new Error("Invalid encrypted secret.");
    const decipher = createDecipheriv("aes-256-gcm", encryptionKeyForRead(version), Buffer.from(ivText, "base64url"));
    decipher.setAuthTag(Buffer.from(tagText, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(ciphertextText, "base64url")), decipher.final()]).toString("utf8");
  } catch (error) {
    if (error instanceof ServiceUnavailableException) throw error;
    throw new ServiceUnavailableException("کلید رمزنگاری اتصال‌ها در دسترس نیست یا با کلید زمان ذخیره یکسان نیست.");
  }
}

function configuredEvents(value: Prisma.JsonValue): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function projectPayload(project: {
  slug: string;
  name: string;
  tagline: string;
  description: string;
}): ContentPayload {
  return {
    slug: project.slug,
    name: project.name,
    tagline: project.tagline,
    description: project.description,
  };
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
  id: string; published: boolean; slug: string; title: string; summary: string;
}) {
  if (!article.published) return;
  await queueContent(db, "article.published", article.id, {
    slug: article.slug, name: article.title, tagline: article.summary,
  });
}

@Injectable()
export class IntegrationsService implements OnModuleInit, OnModuleDestroy {
  private timer: NodeJS.Timeout | undefined;
  private processing = false;

  constructor(@Inject(Database) private readonly db: Database) {}

  onModuleInit() {
    // Keep a conservative pace for Telegram's per-channel broadcast limits.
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

    if (enabled && (input.enabled === true && !existing.enabled || secretChanged || targetChanged)) {
      await verifyTelegram(target, decryptSecret(secret));
    }

    return this.db.$transaction(async (tx) => {
      const updated = await tx.integrationDestination.update({
        where: { id, updatedAt: existing.updatedAt },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.target !== undefined ? { target: input.target } : {}),
          ...(secretChanged ? { encryptedSecret: secret } : {}),
          ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
          ...(input.events !== undefined ? { events: input.events } : {}),
        },
      });

      if (input.events) {
        await tx.integrationDelivery.deleteMany({
          where: { integrationId: id, event: { notIn: input.events }, status: { in: ["queued", "failed"] } },
        });
      }
      let queuedHistoricalCount = 0;
      if (targetChanged) {
        await tx.integrationDelivery.deleteMany({ where: { integrationId: id } });
        if (enabled) queuedHistoricalCount = await this.enqueueHistory(tx, updated.id);
      } else if (enabled && !existing.enabled) {
        queuedHistoricalCount = await this.enqueueHistory(tx, updated.id);
      }
      return { id: updated.id, name: updated.name, target: updated.target, enabled: updated.enabled, hasToken: true, queuedHistoricalCount };
    }, { timeout: 60_000 }).catch((error: unknown) => {
      if (error && typeof error === "object" && "code" in error && error.code === "P2025") {
        throw new ConflictException("تنظیمات کانال تغییر کرده است. صفحه را تازه و دوباره تلاش کنید.");
      }
      throw error;
    });
  }

  async verify(id: string) {
    const integration = await this.getTelegram(id);
    const result = await verifyTelegram(integration.target, decryptSecret(integration.encryptedSecret));
    return { ok: true, channel: result.title ?? result.username ?? integration.target, type: result.type };
  }

  async syncProjects(id: string) {
    const integration = await this.getTelegram(id);
    if (!integration.enabled || !configuredEvents(integration.events).includes(PROJECT_CREATED)) {
      throw new BadRequestException("برای همگام‌سازی پروژه‌ها، کانال و ارسال پروژه را فعال کنید.");
    }
    const queued = await this.db.$transaction(async (tx) => {
      await tx.integrationDelivery.updateMany({
        where: { integrationId: id, event: PROJECT_CREATED, status: "failed" },
        data: { status: "queued", attempts: 0, lastError: null, nextAttemptAt: new Date() },
      });
      return this.enqueueHistory(tx, id);
    }, { timeout: 60_000 });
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

  async replaceSentProjects(id: string, expectedTarget: string, sentBefore: Date) {
    const integration = await this.getTelegram(id);
    if (integration.target !== expectedTarget || !integration.enabled ||
        !configuredEvents(integration.events).includes(PROJECT_CREATED)) {
      throw new BadRequestException("کانال مورد نظر برای ارسال پروژه فعال نیست.");
    }
    const deliveries = await this.db.integrationDelivery.findMany({
      where: { integrationId: id, event: PROJECT_CREATED, status: "sent", sentAt: { lte: sentBefore } },
      select: { id: true, externalId: true, sentAt: true },
      orderBy: { sentAt: "asc" },
    });
    const batches = deliveries.map((row) => {
      const ids = row.externalId?.split(",").filter(Boolean).map(Number);
      if (!ids?.length || ids.some((value) => !Number.isSafeInteger(value) || value <= 0) ||
          !row.sentAt || Date.now() - row.sentAt.getTime() >= 48 * 60 * 60_000) {
        throw new BadRequestException("حداقل یک ارسال قدیمی شناسهٔ معتبر ندارد یا خارج از مهلت حذف تلگرام است.");
      }
      return { deliveryId: row.id, ids };
    });
    const token = decryptSecret(integration.encryptedSecret);
    let queued = 0;
    // Telegram accepts up to 100 IDs per request. Each project normally has up to six images.
    let batch: typeof batches = [];
    let size = 0;
    const replaceBatch = async () => {
      if (!batch.length) return;
      const deleted = await telegramRequest<boolean>(token, "deleteMessages", {
        chat_id: expectedTarget, message_ids: batch.flatMap(({ ids }) => ids),
      });
      if (!deleted) throw new BadGatewayException("تلگرام حذف پیام‌های قبلی را تأیید نکرد.");
      const result = await this.db.integrationDelivery.updateMany({
        where: { id: { in: batch.map(({ deliveryId }) => deliveryId) }, status: "sent", sentAt: { lte: sentBefore } },
        data: { status: "queued", attempts: 0, externalId: null, sentAt: null, lastError: null, nextAttemptAt: new Date() },
      });
      queued += result.count;
      batch = [];
      size = 0;
    };
    for (const row of batches) {
      if (size + row.ids.length > 100) await replaceBatch();
      batch.push(row);
      size += row.ids.length;
    }
    await replaceBatch();
    return { queued };
  }

  async refreshSentContentText(id: string, expectedTarget: string, event: ContentEvent, entityId: string, hasCaption: boolean) {
    const integration = await this.getTelegram(id);
    if (integration.target !== expectedTarget) throw new BadRequestException("مقصد تلگرام تغییر کرده است.");
    const delivery = await this.db.integrationDelivery.findUnique({
      where: { integrationId_event_entityId: { integrationId: id, event, entityId } },
      select: { status: true, externalId: true },
    });
    const content = await this.loadContent(event, entityId);
    // The first message in a project album carries the caption.
    const firstId = delivery?.externalId?.split(",")[0];
    const messageId = Number(firstId);
    if (!content || delivery?.status !== "sent" || !Number.isSafeInteger(messageId) || messageId <= 0) {
      throw new BadRequestException("پیام قابل ویرایش پیدا نشد.");
    }

    const token = decryptSecret(integration.encryptedSecret);
    const text = formatContentMessage(event, content.data, hasCaption);
    return telegramRequest(token, hasCaption ? "editMessageCaption" : "editMessageText", {
      chat_id: expectedTarget, message_id: messageId, parse_mode: "HTML",
      ...(hasCaption ? { caption: text } : { text, link_preview_options: { is_disabled: true } }),
    });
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

  private async enqueueHistory(db: IntegrationDb, integrationId: string) {
    const integration = await db.integrationDestination.findUnique({ where: { id: integrationId }, select: { events: true } });
    if (!integration || !configuredEvents(integration.events).includes(PROJECT_CREATED)) return 0;
    let queued = 0;
    let cursor: string | undefined;
    while (true) {
      const projects = await db.project.findMany({
        take: 500,
        ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
        orderBy: { id: "asc" },
      });
      if (!projects.length) break;
      const existing = await db.integrationDelivery.findMany({
        where: { integrationId, event: PROJECT_CREATED, entityId: { in: projects.map(({ id }) => id) } },
        select: { entityId: true },
      });
      const existingIds = new Set(existing.map(({ entityId }) => entityId));
      const missing = projects.filter((project) => !existingIds.has(project.id));
      for (const project of missing) {
        await db.integrationDelivery.upsert({
          where: { integrationId_event_entityId: { integrationId, event: PROJECT_CREATED, entityId: project.id } },
          create: {
            integrationId,
            event: PROJECT_CREATED,
            entityId: project.id,
            payload: { ...projectPayload(project) },
          },
          update: {},
        });
      }
      queued += missing.length;
      cursor = projects[projects.length - 1]?.id;
      if (projects.length < 500) break;
    }
    return queued;
  }

  private async loadContent(event: ContentEvent, id: string): Promise<{ data: ContentPayload; images: TelegramImage[] } | null> {
    if (event === "project.created") {
      const project = await this.db.project.findUnique({
        where: { id },
        select: {
          slug: true, name: true, tagline: true, description: true,
          images: {
            orderBy: [{ position: "asc" }, { id: "asc" }],
            select: { data: true, mimeType: true },
          },
        },
      });
      return project ? { data: projectPayload(project), images: project.images } : null;
    }

    if (event === "tool.published") {
      const tool = await this.db.tool.findUnique({
        where: { id, status: "approved" },
        select: {
          slug: true, name: true, tagline: true, description: true,
          worksFromIran: true, iranPayment: true, persianSupport: true,
          cover: { select: { data: true, mimeType: true } },
        },
      });
      if (!tool) return null;
      return {
        data: {
          slug: tool.slug, name: tool.name, tagline: tool.tagline, description: tool.description,
          details: [
            { label: "دسترسی از ایران", value: yesNoLabels[tool.worksFromIran] ?? "" },
            { label: "پرداخت از ایران", value: yesNoLabels[tool.iranPayment] ?? "" },
            { label: "پشتیبانی فارسی", value: yesNoLabels[tool.persianSupport] ?? "" },
          ],
        },
        images: tool.cover ? [tool.cover] : [],
      };
    }

    const article = await this.db.article.findUnique({
      where: { id, published: true },
      select: {
        slug: true, title: true, summary: true, premium: true,
        cover: { select: { data: true, mimeType: true } },
      },
    });
    return article ? {
      data: {
        slug: article.slug, name: article.title, tagline: article.summary,
        details: [
          ...(article.premium ? [{ label: "دسترسی", value: "ویژهٔ اعضای پلاس" }] : []),
        ],
      },
      images: article.cover ? [article.cover] : [],
    } : null;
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
          if (!content) {
            await this.db.integrationDelivery.deleteMany({
              where: { id: candidate.id, status: "sending", attempts: candidate.attempts + 1 },
            });
            continue;
          }
          const messageIds = await sendTelegramContent(token, candidate.integration.target, event, content.data, content.images);
          await this.db.integrationDelivery.updateMany({
            where: { id: candidate.id, status: "sending", attempts: candidate.attempts + 1 },
            data: { status: "sent", externalId: messageIds.join(","), sentAt: new Date(), lastError: null },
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

const yesNoLabels: Record<string, string> = { yes: "دارد", no: "ندارد" };

function formatContentMessage(event: ContentEvent, content: ContentPayload, hasPhotos: boolean) {
  const origin = telegramSiteOrigin();
  const path = contentPaths[event];
  const name = content.name.trim().slice(0, 120);
  const tagline = content.tagline.trim().slice(0, event === "article.published" ? 600 : 200);
  const description = content.description?.trim().replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
  const metadataLength = content.details?.reduce((total, { label, value }) =>
    total + (value ? label.length + value.length + 3 : 0), 0) ?? 0;
  const descriptionLimit = hasPhotos
    ? Math.max(0, 1000 - name.length - tagline.length - metadataLength)
    : 3100;
  const summary = description && descriptionLimit > 0 && description.length > descriptionLimit
    ? `${description.slice(0, descriptionLimit - 1).trimEnd()}…`
    : descriptionLimit > 0 ? description : undefined;
  const details = content.details?.filter(({ value }) => value).map(({ label, value }) =>
    `<b>${escapeHtml(label)}:</b> ${escapeHtml(value)}`,
  ).join("\n");
  return [
    link(name, `${origin}/${path}/${encodeURIComponent(content.slug)}`),
    tagline && escapeHtml(tagline),
    summary && escapeHtml(summary),
    details,
  ].filter(Boolean).join("\n\n");
}

interface TelegramImage {
  data: Uint8Array;
  mimeType: string;
}

async function sendTelegramContent(token: string, target: string, event: ContentEvent, content: ContentPayload, images: TelegramImage[]) {
  const text = formatContentMessage(event, content, images.length > 0);
  const messageIds: number[] = [];
  if (!images.length) {
    const result = await telegramRequest(token, "sendMessage", {
      chat_id: target, text, parse_mode: "HTML", link_preview_options: { is_disabled: true },
    });
    return [telegramMessageId(result)];
  }

  for (let start = 0; start < images.length; start += 10) {
    const batch = images.slice(start, start + 10);
    const form = new FormData();
    form.set("chat_id", target);

    if (batch.length === 1) {
      attachImage(form, "photo", batch[0]);
      if (start === 0) {
        form.set("caption", text);
        form.set("parse_mode", "HTML");
      }
      messageIds.push(telegramMessageId(await telegramRequest(token, "sendPhoto", form)));
      continue;
    }

    const media = batch.map((image, index) => {
      const key = `photo${index}`;
      attachImage(form, key, image);
      return {
        type: "photo", media: `attach://${key}`,
        ...(start === 0 && index === 0 ? { caption: text, parse_mode: "HTML" } : {}),
      };
    });
    form.set("media", JSON.stringify(media));
    const result = await telegramRequest<unknown>(token, "sendMediaGroup", form);
    if (!Array.isArray(result) || result.length !== batch.length) {
      throw new BadGatewayException("تلگرام شناسهٔ عکس‌های ارسال‌شده را برنگرداند.");
    }
    messageIds.push(...result.map(telegramMessageId));
  }
  return messageIds;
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
  const body = response.data as { ok?: boolean; result?: T } | null;
  if (response.status !== 200 || !body?.ok || !body.result) {
    if (response.status === 401) throw new BadRequestException("توکن ربات در تلگرام معتبر نیست. توکن تازه را در تنظیمات کانال ذخیره کنید.");
    if (response.status === 403) throw new BadRequestException("تلگرام دسترسی ربات به مقصد را رد کرد. عضویت و مجوز ارسال ربات را بررسی کنید.");
    if (response.status === 400) throw new BadRequestException("تلگرام درخواست را رد کرد. شناسهٔ مقصد و مجوزهای ربات را بررسی کنید.");
    throw new BadGatewayException(`Telegram API پاسخ ${response.status} داد.`);
  }
  return body.result;
}

async function verifyTelegram(target: string, token: string) {
  const bot = await telegramRequest(token, "getMe");
  const chat = await telegramRequest(token, "getChat", { chat_id: target });
  if (chat.type !== "channel" && chat.type !== "supergroup") {
    throw new BadRequestException("مقصد باید کانال یا سوپرگروه تلگرام باشد.");
  }
  const member = await telegramRequest(token, "getChatMember", { chat_id: target, user_id: bot.id });
  if (chat.type === "channel" && !["administrator", "creator"].includes(String(member.status))) {
    throw new BadRequestException("ربات را در کانال ادمین کنید و اجازه ارسال پست بدهید.");
  }
  if (chat.type === "channel" && member.status === "administrator" && member.can_post_messages !== true) {
    throw new BadRequestException("برای ربات اجازه انتشار پست در کانال را فعال کنید.");
  }
  if (chat.type === "supergroup" && (["left", "kicked"].includes(String(member.status)) ||
      member.status === "restricted" && (member.is_member !== true || member.can_send_messages !== true))) {
    throw new BadRequestException("ربات عضو این گروه نیست.");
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

  @Post("telegram/:id/sync-projects")
  async syncProjects(@Param("id") id: string, @Req() req: Request) {
    await this.rbac.requireAdmin(req, "integrations.manage");
    return this.integrations.syncProjects(id);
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
