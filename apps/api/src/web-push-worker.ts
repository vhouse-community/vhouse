import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { Database } from './database';
import { formatPushPayload, isNotificationKind, resolveNotificationLocale } from './notifications';
import { pushDigest, readStoredPushSubscription, webPushConfiguration, type WebPushConfig } from './web-push-config';
import { PushTransportError, WebPushTransport } from './web-push-transport';

const DAY = 86400000, MAX_ATTEMPTS = 5, LEASE_MS = 60000;
const active = ['queued', 'sending'];
const terminal = ['accepted', 'failed', 'skipped', 'expired'];
type NoticeTarget = { userId: string; kind: string | null; eventKey: string | null };
type Outcome = 'accepted' | 'retried' | 'failed' | 'skipped' | 'expired';

function earlier(...dates: Date[]) { return new Date(Math.min(...dates.map(date => date.getTime()))); }

// A historical inbox entry can remain accurate while the underlying content
// has become irrelevant, read, hidden, or no longer belongs to the member.
export async function pushTargetStillRelevant(db: Database, notice: NoticeTarget) {
  const [prefix, id, date] = notice.eventKey?.split(':') ?? [];
  if (!id) return false;
  switch (notice.kind) {
    case 'direct_message':
      return prefix === 'message' && !!await db.message.findFirst({ where: { id, recipientId: notice.userId, read: false }, select: { id: true } });
    case 'maker_followed':
      return prefix === 'follow' && !!date && !!await db.follow.findUnique({ where: {
        followerId_followedId: { followerId: id, followedId: notice.userId },
      }, select: { followerId: true } });
    case 'discussion_reply': {
      if (prefix !== 'reply') return false;
      const reply = await db.reply.findFirst({ where: { id, post: { hidden: false }, makerId: { not: notice.userId } },
        select: { post: { select: { makerId: true } }, parent: { select: { makerId: true } } } });
      return !!reply && (reply.parent?.makerId ?? reply.post.makerId) === notice.userId;
    }
    case 'post_published':
      return prefix === 'post' && !!await db.post.findFirst({ where: { id, hidden: false, groupId: null,
        maker: { followers: { some: { followerId: notice.userId } } } }, select: { id: true } });
    case 'project_feedback':
      return prefix === 'post' && !!await db.post.findFirst({ where: { id, hidden: false, groupId: null, makerId: { not: notice.userId },
        project: { OR: [{ makerId: notice.userId }, { coOwners: { some: { id: notice.userId } } }] } }, select: { id: true } });
    default: return false;
  }
}

export function nextPushAttempt(now: Date, attempts: number, retryAfter?: string) {
  const backoff = Math.min(3600000, 30000 * 2 ** Math.max(0, attempts - 1));
  const provider = retryAfter && /^\d+$/.test(retryAfter) ? Math.min(DAY, Number(retryAfter) * 1000) :
    retryAfter ? new Date(retryAfter).getTime() - now.getTime() : 0;
  // Respect a provider's longer Retry-After. The caller expires work when
  // this would exceed the event's lifetime rather than retrying prematurely.
  return new Date(now.getTime() + Math.max(backoff, Number.isFinite(provider) ? Math.min(DAY, provider) : 0));
}

@Injectable()
export class WebPushWorker implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(WebPushWorker.name);
  private timer?: ReturnType<typeof setInterval>;
  private running = false;
  constructor(@Inject(Database) private readonly db: Database, @Inject(WebPushTransport) private readonly transport: WebPushTransport) {}

  onApplicationBootstrap() {
    if (process.env.NODE_ENV === 'test') return;
    if (!webPushConfiguration()) {
      if (process.env.WEB_PUSH_ENABLED === 'true') this.logger.warn('web_push_explicitly_enabled_without_valid_configuration');
      return;
    }
    this.timer = setInterval(() => void this.tick(), 15000);
    this.timer.unref?.();
  }

  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  private async tick() {
    if (this.running) return;
    this.running = true;
    try {
      const result = await this.runOnce();
      if (result && Object.values(result).some(Boolean)) this.logger.log('delivery_batch ' + JSON.stringify(result));
    } catch { this.logger.warn('delivery_batch_failed'); }
    finally { this.running = false; }
  }

  // Atomic transfer from the canonical notice's outbox marker to independent
  // per-device jobs. A failed fanout rolls back ONLY this worker transaction;
  // losing a session concurrently cannot roll back a reply or message.
  async fanout(id: string, now: Date, config: WebPushConfig) {
    return this.db.$transaction(async tx => {
      const won = await tx.notification.updateMany({ where: { id, pushPending: true }, data: { pushPending: false } });
      if (!won.count) return 0;
      const notice = await tx.notification.findUniqueOrThrow({ where: { id }, select: {
        userId: true, kind: true, read: true, createdAt: true, user: { select: { notificationPushPublications: true } },
      } });
      const cutoff = new Date(notice.createdAt.getTime() + DAY);
      if (notice.read || !isNotificationKind(notice.kind) || cutoff <= now ||
          (notice.kind === 'post_published' && !notice.user.notificationPushPublications)) return 0;
      const devices = await tx.pushSubscription.findMany({ where: {
        createdAt: { lt: notice.createdAt }, vapidFingerprint: config.fingerprint,
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        session: { userId: notice.userId, expiresAt: { gt: now } },
      }, take: 10, select: { id: true, expiresAt: true, session: { select: { expiresAt: true } } } });
      if (devices.length) await tx.notificationPushDelivery.createMany({ data: devices.map(device => ({
        notificationId: id, subscriptionId: device.id, nextAttemptAt: now,
        expiresAt: earlier(cutoff, device.expiresAt ?? cutoff, device.session.expiresAt),
      })) });
      return devices.length;
    });
  }

  private async clean(now: Date) {
    const expiredDevices = await this.db.pushSubscription.findMany({
      where: { OR: [{ expiresAt: { lte: now } }, { session: { expiresAt: { lte: now } } }] },
      take: 100, select: { id: true },
    });
    if (expiredDevices.length) await this.db.pushSubscription.deleteMany({ where: {
      id: { in: expiredDevices.map(device => device.id) },
      OR: [{ expiresAt: { lte: now } }, { session: { expiresAt: { lte: now } } }],
    } });
    const expired = await this.db.notificationPushDelivery.findMany({ where: { status: { in: active }, expiresAt: { lte: now } },
      take: 100, select: { id: true } });
    if (expired.length) await this.db.notificationPushDelivery.updateMany({ where: {
      id: { in: expired.map(job => job.id) }, status: { in: active }, expiresAt: { lte: now },
    }, data: { status: 'expired', lastError: 'expired' } });
    const old = await this.db.notificationPushDelivery.findMany({ where: { status: { in: terminal }, updatedAt: { lt: new Date(now.getTime() - 7 * DAY) } },
      take: 100, select: { id: true } });
    if (old.length) await this.db.notificationPushDelivery.deleteMany({ where: { id: { in: old.map(job => job.id) }, status: { in: terminal } } });
  }

  // Both replicating workers and a crashed worker are safe: an attempt owns
  // a bounded lease, and every completion compares the claimed version.
  async deliver(id: string, now: Date, config: WebPushConfig): Promise<Outcome | null> {
    const job = await this.db.notificationPushDelivery.findUnique({ where: { id }, select: { status: true, attempts: true, nextAttemptAt: true, expiresAt: true } });
    if (!job || !active.includes(job.status) || job.nextAttemptAt > now || job.expiresAt <= now) return null;
    const current = { id, status: job.status, attempts: job.attempts, nextAttemptAt: job.nextAttemptAt };
    if (job.attempts >= MAX_ATTEMPTS) {
      const exhausted = await this.db.notificationPushDelivery.updateMany({ where: current, data: { status: 'failed', lastError: 'attempts_exhausted' } });
      return exhausted.count ? 'failed' : null;
    }
    const attempt = job.attempts + 1, lease = new Date(now.getTime() + LEASE_MS);
    const won = await this.db.notificationPushDelivery.updateMany({ where: current, data: { status: 'sending', attempts: attempt, nextAttemptAt: lease } });
    if (!won.count) return null;
    const claim = { id, status: 'sending', attempts: attempt, nextAttemptAt: lease };
    const finish = async (status: Exclude<Outcome,'retried'>, code: string | null): Promise<Outcome> => {
      await this.db.notificationPushDelivery.updateMany({ where: claim, data: { status, lastError: code } });
      return status;
    };
    const retry = async (code: string, retryAfter?: string): Promise<Outcome> => {
      if (attempt >= MAX_ATTEMPTS) return finish('failed', code);
      const next = nextPushAttempt(new Date(Math.max(now.getTime(), Date.now())), attempt, retryAfter);
      if (next >= job.expiresAt) return finish('expired', 'retry_exceeds_lifetime');
      await this.db.notificationPushDelivery.updateMany({ where: claim, data: { status: 'queued', nextAttemptAt: next, lastError: code } });
      return 'retried';
    };
    const delivery = await this.db.notificationPushDelivery.findUnique({ where: claim, include: {
      notification: { select: { id: true, userId: true, kind: true, eventKey: true, read: true,
        user: { select: { notificationLocale: true, notificationPushPublications: true } } } },
      subscription: { include: { session: { select: { userId: true, expiresAt: true } } } },
    } });
    if (!delivery) return null;
    const { notification: notice, subscription: device } = delivery;
    if (notice.userId !== device.session.userId || device.session.expiresAt <= now ||
        (device.expiresAt && device.expiresAt <= now) || device.vapidFingerprint !== config.fingerprint ||
        notice.read || !isNotificationKind(notice.kind) ||
        (notice.kind === 'post_published' && !notice.user.notificationPushPublications) ||
        !await pushTargetStillRelevant(this.db, notice)) return finish('skipped', 'no_longer_eligible');
    const exactDevice = { id: device.id, endpointHash: device.endpointHash,
      encryptedSubscription: device.encryptedSubscription, updatedAt: device.updatedAt };
    const retire = () => this.db.pushSubscription.deleteMany({ where: exactDevice });
    const subscription = readStoredPushSubscription(device.encryptedSubscription, device.endpointHash);
    if (!subscription) {
      // An unusable device is no longer enabled. Compare its exact version
      // so a simultaneous renewal/re-enrollment isn't lost.
      await retire();
      return finish('failed', 'invalid_subscription');
    }
    // Resource lookups/decryption are asynchronous. Check current session,
    // consent, read state, device version and claim once more immediately
    // before transport; never hold a DB lock while contacting a provider.
    const sendAt = new Date(Math.max(now.getTime(), Date.now()));
    if (job.expiresAt <= sendAt) return finish('expired', 'expired');
    const live = await this.db.notificationPushDelivery.findFirst({ where: {
      ...claim, expiresAt: { gt: sendAt },
      notification: { userId: notice.userId, read: false,
        ...(notice.kind === 'post_published' ? { user: { notificationPushPublications: true } } : {}) },
      subscription: { ...exactDevice, vapidFingerprint: config.fingerprint,
        OR: [{ expiresAt: null }, { expiresAt: { gt: sendAt } }],
        session: { userId: notice.userId, expiresAt: { gt: sendAt } } },
    }, select: { notification: { select: { user: { select: { notificationLocale: true } } } } } });
    if (!live) return finish('skipped', 'no_longer_eligible');
    // No actor, resource title, content or account identifier in lock-screen
    // messages. An already accepted in-flight push cannot be recalled on logout.
    const payload = formatPushPayload(resolveNotificationLocale(live.notification.user.notificationLocale), notice.kind, notice.id);
    const ttl = Math.max(1, Math.floor((Math.min(job.expiresAt.getTime(), sendAt.getTime() + 3600000) - sendAt.getTime()) / 1000));
    let result;
    try { result = await this.transport.send(subscription, payload, config, ttl, notice.kind === 'post_published' ? 'low' : 'normal', pushDigest(notice.id).slice(0, 32)); }
    catch (error) {
      const safe = error instanceof PushTransportError ? error : new PushTransportError('provider_unavailable', true);
      return safe.retryable ? retry(safe.code) : finish('failed', safe.code);
    }
    const status = result.status;
    if (status >= 200 && status < 300) return finish('accepted', null);
    if (status === 404 || status === 410) {
      await retire();
      return finish('failed', 'endpoint_retired');
    }
    if (status === 429 || status >= 500 && status < 600) return retry('provider_' + status, result.retryAfter);
    return finish('failed', 'provider_rejected_' + status);
  }

  async runOnce(at?: Date) {
    const now = at ?? new Date();
    const clock = () => at ?? new Date();
    const config = webPushConfiguration();
    if (!config) return null;
    const result = { queued: 0, accepted: 0, retried: 0, failed: 0, skipped: 0, expired: 0, workerErrors: 0 };
    await this.clean(now);
    const pending = await this.db.notification.findMany({ where: { pushPending: true },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: 50, select: { id: true } });
    for (const notice of pending) {
      try { result.queued += await this.fanout(notice.id, clock(), config); }
      catch { result.workerErrors++; }
    }
    const jobs = await this.db.notificationPushDelivery.findMany({ where: {
      status: { in: active }, nextAttemptAt: { lte: now }, expiresAt: { gt: now },
    }, orderBy: [{ nextAttemptAt: 'asc' }, { id: 'asc' }], take: 8, select: { id: true } });
    await Promise.all(jobs.map(async job => {
      try { const outcome = await this.deliver(job.id, clock(), config); if (outcome) result[outcome]++; }
      catch { result.workerErrors++; } // Lease recovery; never log a DB/provider error containing subscription data.
    }));
    return result;
  }
}
