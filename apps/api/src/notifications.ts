import { BadRequestException } from '@nestjs/common';
import type { Prisma } from './generated/prisma/client';
import { z } from 'zod';
import { webPushConfiguration } from './web-push-config';

export const notificationLocale = z.enum(['en', 'fa', 'ru']);
export type NotificationLocale = z.infer<typeof notificationLocale>;
export type NotificationKind = 'post_published' | 'project_feedback' | 'discussion_reply' | 'maker_followed' | 'direct_message';
type Event = { kind: NotificationKind; key: string; actor: { id: string; name: string }; href: string; title?: string };
type NotificationDb = Pick<Prisma.TransactionClient, 'notification' | 'follow' | 'user'>;
type DisplayRow = { text: string; href: string; kind: string | null; actorName: string | null; resourceTitle: string | null };

export const notificationDisplaySelect = { text: true, href: true, kind: true, actorName: true, resourceTitle: true } as const;
export const notificationInboxSelect = { id: true, userId: true, read: true, createdAt: true, ...notificationDisplaySelect } as const;
type InboxRow = Prisma.NotificationGetPayload<{ select: typeof notificationInboxSelect }>;
const inboxCursor = z.object({ id: z.string().min(1).max(120), createdAt: z.iso.datetime() });

export function notificationBefore(cursor?: string): Prisma.NotificationWhereInput {
  if (!cursor) return {};
  try {
    if (!/^[A-Za-z0-9_-]+$/.test(cursor)) throw new Error('Invalid cursor encoding');
    const { id, createdAt } = inboxCursor.parse(JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')));
    const date = new Date(createdAt);
    return { OR: [{ createdAt: { lt: date } }, { createdAt: date, id: { lt: id } }] };
  } catch { throw new BadRequestException('Invalid notification cursor.'); }
}

export function nextNotificationCursor(row: Pick<InboxRow, 'id' | 'createdAt'>) {
  return Buffer.from(JSON.stringify({ id: row.id, createdAt: row.createdAt.toISOString() })).toString('base64url');
}

export function presentNotification(row: InboxRow, locale: NotificationLocale) {
  return { id: row.id, userId: row.userId, read: row.read, createdAt: row.createdAt, ...formatNotification(row, locale) };
}


export function resolveNotificationLocale(preferred?: string | null, fallback?: string | null): NotificationLocale {
  return notificationLocale.safeParse(preferred).data ?? notificationLocale.safeParse(fallback).data ?? 'en';
}

export async function notificationLanguage(db: Pick<Prisma.TransactionClient, 'user'>, userId: string, fallback?: string) {
  const member = await db.user.findUnique({ where: { id: userId }, select: { notificationLocale: true } });
  return resolveNotificationLocale(member?.notificationLocale, fallback);
}

// Untrusted author names/titles stay plain text; remove control characters and
// bidi override characters (not ordinary Persian ZWNJ or natural RTL text).
function clean(value: string, limit: number) {
  return Array.from(value.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/gu, ' ').replace(/\s+/gu, ' ').trim()).slice(0, limit).join('');
}

const templates = {
  en: {
    post_published: ['New publication', (name: string, title: string) => `${name} published ${title}`],
    project_feedback: ['Project discussion', (name: string, title: string) => name + ' posted about your project "' + title + '"'],
    discussion_reply: ['New reply', (name: string) => `${name} replied to your discussion`],
    maker_followed: ['New follower', (name: string) => `${name} followed you`],
    direct_message: ['New message', (name: string) => `New message from ${name}`],
  },
  fa: {
    post_published: ['نوشتهٔ جدید', (name: string, title: string) => `${name} نوشتهٔ «${title}» را منتشر کرد.`],
    project_feedback: ['گفت‌وگوی جدید دربارهٔ پروژه', (name: string, title: string) => name + ' دربارهٔ پروژهٔ «' + title + '» شما مطلبی منتشر کرد.'],
    discussion_reply: ['پاسخ جدید', (name: string) => `${name} به گفت‌وگوی شما پاسخ داد.`],
    maker_followed: ['دنبال‌کنندهٔ جدید', (name: string) => `${name} شما را دنبال کرد.`],
    direct_message: ['پیام جدید', (name: string) => `پیام جدید از ${name}`],
  },
  ru: {
    post_published: ['Новая публикация', (name: string, title: string) => `Новая публикация от ${name}: «${title}»`],
    project_feedback: ['Обсуждение проекта', (name: string, title: string) => 'Новое обсуждение вашего проекта «' + title + '» от ' + name],
    discussion_reply: ['Новый ответ', (name: string) => `Новый ответ в вашем обсуждении от ${name}`],
    maker_followed: ['Новый подписчик', (name: string) => `У вас новый подписчик: ${name}`],
    direct_message: ['Новое сообщение', (name: string) => `Новое сообщение от ${name}`],
  },
} satisfies Record<NotificationLocale, Record<NotificationKind, [string, (name: string, title: string) => string]>>;

export function safeNotificationHref(href: string): string | null {
  if (!href.startsWith('/') || href.startsWith('//') || /[\\\s\u0000-\u001f\u007f]|%(?:2f|5c|00|0[ad])/i.test(href)) return null;
  try {
    const origin = 'https://vhouse.invalid';
    const url = new URL(href, origin);
    return url.origin === origin && !url.pathname.startsWith('//') ? url.pathname + url.search + url.hash : null;
  } catch { return null; }
}

export function isNotificationKind(kind: string | null): kind is NotificationKind {
  return kind !== null && Object.hasOwn(templates.en, kind);
}

export function formatNotification(row: DisplayRow, locale: NotificationLocale) {
  const href = safeNotificationHref(row.href);
  // Never guess the actor/title by parsing historical or malformed free text.
  if (!isNotificationKind(row.kind) || !row.actorName || ((row.kind === 'post_published' || row.kind === 'project_feedback') && !row.resourceTitle)) {
    return { kind: null, title: null, text: row.text, locale: null, href };
  }
  const [title, body] = templates[locale][row.kind];
  return { kind: row.kind, title, text: body(row.actorName, row.resourceTitle ?? ''), locale, href };
}

// Lock-screen payloads are intentionally generic. No sender, project title,
// message body, account identity or external destination leaves the inbox.
export function formatPushPayload(locale: NotificationLocale, kind: NotificationKind, id: string) {
  const body = {
    en: 'Open V-House to see your new notification.',
    fa: 'برای دیدن اعلان جدید، V-House را باز کنید.',
    ru: 'Откройте V-House, чтобы посмотреть новое уведомление.',
  }[locale];
  return { v: 1, title: templates[locale][kind][0], body, locale,
    href: '/' + locale + '/notifications#notification-' + id, tag: 'vhouse-notice-' + id };
}

export function projectInboxText(locale: NotificationLocale) {
  return { en: 'Unread notification related to this public project.', fa: 'اعلان خوانده‌نشده‌ای دربارهٔ این پروژهٔ عمومی.', ru: 'Непрочитанное уведомление об этом публичном проекте.' }[locale];
}

// These event IDs belong to resources created in the same transaction. The
// composite unique key provides a final barrier to duplicate recipient writes.
export async function recordNotification(db: NotificationDb, recipients: string[], event: Event) {
  const actorName = clean(event.actor.name, 120) || 'V-House';
  const resourceTitle = event.title === undefined ? null : clean(event.title, 160) || '…';
  const href = safeNotificationHref(event.href);
  if (!href) throw new Error('Unsafe internal notification destination.');
  const row = { kind: event.kind, eventKey: event.key, actorName, resourceTitle, href,
    text: templates.en[event.kind][1](actorName, resourceTitle ?? '') };
  const targets = [...new Set(recipients)].filter(id => id !== event.actor.id);
  if (!targets.length) return;
  // The notice itself is the durable outbox marker. No device lookup or
  // transport failure can roll back this community action. Publication
  // eligibility is captured at event time; dispatch rechecks consent.
  const configured = !!webPushConfiguration();
  const eligible = configured && event.kind === 'post_published'
    ? new Set((await db.user.findMany({ where: { id: { in: targets }, notificationPushPublications: true }, select: { id: true } })).map(user => user.id))
    : null;
  await db.notification.createMany({ data: targets.map(userId => ({ userId, ...row,
    pushPending: configured && (eligible === null || eligible.has(userId)) })) });
}

export async function notifyReply(db: NotificationDb, recipient: string, actor: Event['actor'], replyId: string, postId: string) {
  await recordNotification(db, [recipient], { kind: 'discussion_reply', key: 'reply:' + replyId, actor, href: '/community/posts/' + encodeURIComponent(postId) + '#replies' });
}

// The caller holds a row lock on the target maker in its transaction (web and
// MCP share this function). Re-following after a 24-hour quiet period is valid;
// repeated toggles/retries before then do not create more notifications.
export async function changeFollow(db: NotificationDb, actor: Event['actor'] & { handle?: string }, recipient: string, active: boolean, now = new Date()) {
  const where = { followerId: actor.id, followedId: recipient };
  if (!active) { await db.follow.deleteMany({ where }); return; }
  const existing = await db.follow.findUnique({ where: { followerId_followedId: where } });
  if (existing) return;
  await db.follow.create({ data: where });
  const prefix = 'follow:' + actor.id + ':';
  const recent = await db.notification.findFirst({ where: { userId: recipient, eventKey: { startsWith: prefix }, createdAt: { gt: new Date(now.getTime() - 86400000) } }, select: { id: true } });
  if (!recent) await recordNotification(db, [recipient], { kind: 'maker_followed', key: prefix + now.toISOString().slice(0, 10), actor, href: actor.handle ? '/builders/' + encodeURIComponent(actor.handle) : '/builders' });
}
