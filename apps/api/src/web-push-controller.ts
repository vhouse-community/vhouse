import { BadRequestException, Body, ConflictException, Controller, Delete, Get, Inject, Patch, Put, Query, Req, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { Auth } from './auth';
import { Database, isConflict } from './database';
import type { Prisma } from './generated/prisma/client';
import { readToken, sessionCookie, tokenHash } from './identity';
import { notificationLocale } from './notifications';
import { encryptSecret } from './secrets';
import { read } from './validation';
import { providerEndpoint, pushDigest, pushSubscriptionDigest, pushSubscriptionInput, readStoredPushSubscription, webPushConfiguration, type BrowserPushSubscription } from './web-push-config';

const MAX_DEVICES_PER_MEMBER = 10;
const binding = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const previousEndpoint = z.string().min(1).max(2048);
const enableInput = z.strictObject({ binding, publicKey: z.string().max(90), subscription: pushSubscriptionInput, locale: notificationLocale });
const renewInput = z.strictObject({ previousEndpoint, previousFingerprint: binding, subscription: pushSubscriptionInput });
const disableInput = z.union([
  z.strictObject({ binding, endpointHash: binding.optional(), revision: binding.optional() }).refine(data => !!data.endpointHash === !!data.revision),
  z.strictObject({ previousEndpoint, previousFingerprint: binding }),
]);

function endpointDigest(endpoint: string) {
  const url = providerEndpoint(endpoint);
  if (!url) throw new BadRequestException('This browser notification service is not supported.');
  return pushDigest(url.href);
}

function subscriptionExpiry(subscription: BrowserPushSubscription) {
  const expiresAt = subscription.expirationTime == null ? null : new Date(subscription.expirationTime);
  if (expiresAt && expiresAt <= new Date()) throw new BadRequestException('This notification subscription expired. Reconnect this device.');
  return expiresAt;
}

type DeviceSession = { hash: string; binding: string; userId: string };

@Controller('hub/notification-push')
export class WebPushController {
  constructor(@Inject(Database) private readonly db: Database, @Inject(Auth) private readonly auth: Auth) {}

  private async deviceSession(req: Request, accountId?: string): Promise<DeviceSession> {
    const user = await this.auth.require(req);
    if (accountId !== undefined && accountId !== user.id) throw new ConflictException('Your account changed. Refresh and try again.');
    const raw = readToken(req.cookies?.[sessionCookie]);
    if (!raw) throw new UnauthorizedException();
    const hash = tokenHash(raw);
    // This non-capability fingerprint prevents an asynchronous permission sheet
    // in an old tab from enrolling a newly signed-in account. Cookie auth and
    // the current session row are still required for every mutation.
    return { hash, binding: pushDigest('vhouse-notification-push:' + hash), userId: user.id };
  }

  private checkBinding(session: DeviceSession, expected: string) {
    if (session.binding !== expected) throw new ConflictException('Your account changed. Refresh and try again.');
  }

  private async lockSession(tx: Prisma.TransactionClient, session: DeviceSession) {
    const locked = await tx.session.updateMany({ where: {
      tokenHash: session.hash, userId: session.userId, expiresAt: { gt: new Date() },
    }, data: { tokenHash: session.hash } });
    if (!locked.count) throw new UnauthorizedException();
  }

  @Get()
  async status(@Req() req: Request, @Query('accountId') accountId?: string) {
    const session = await this.deviceSession(req, accountId), config = webPushConfiguration();
    const [member, sub] = await Promise.all([
      this.db.user.findUniqueOrThrow({ where: { id: session.userId }, select: { notificationLocale: true, notificationPushPublications: true } }),
      this.db.pushSubscription.findUnique({ where: { sessionTokenHash: session.hash }, select: {
        endpointHash: true, encryptedSubscription: true, vapidFingerprint: true, expiresAt: true, session: { select: { expiresAt: true } },
      } }),
    ]);
    const usable = sub && config && sub.vapidFingerprint === config.fingerprint &&
      (!sub.expiresAt || sub.expiresAt > new Date()) && sub.session.expiresAt > new Date()
      ? readStoredPushSubscription(sub.encryptedSubscription, sub.endpointHash) : null;
    return { configured: !!config, publicKey: config?.publicKey ?? null, binding: session.binding,
      locale: notificationLocale.safeParse(member.notificationLocale).data ?? null,
      includePublications: member.notificationPushPublications,
      device: sub ? { endpointHash: sub.endpointHash, revision: pushDigest(sub.encryptedSubscription),
        active: !!usable, subscriptionFingerprint: usable ? pushSubscriptionDigest(usable) : null,
        until: new Date(Math.min(sub.session.expiresAt.getTime(), sub.expiresAt?.getTime() ?? Infinity)).toISOString() } : null };
  }

  @Put('subscription')
  async enable(@Body() input: unknown, @Req() req: Request) {
    const session = await this.deviceSession(req), data = read(enableInput, input);
    this.checkBinding(session, data.binding);
    const config = webPushConfiguration();
    if (!config) throw new ServiceUnavailableException('Device notifications are not configured.');
    if (config.publicKey !== data.publicKey) throw new ConflictException('Notification configuration changed. Reconnect this device.');
    const now = new Date(), expiresAt = subscriptionExpiry(data.subscription);
    const endpointHash = endpointDigest(data.subscription.endpoint);
    const encryptedSubscription = encryptSecret(JSON.stringify(data.subscription));
    try {
      return await this.db.$transaction(async tx => {
        await this.lockSession(tx, session);
        // Serialize multiple devices for this account on PostgreSQL. The
        // session update above has already taken a SQLite write transaction.
        if (/^postgres/.test(process.env.DATABASE_URL ?? '')) await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${session.userId} FOR UPDATE`;
        const current = await tx.pushSubscription.findUnique({ where: { sessionTokenHash: session.hash } });
        const endpointOwner = await tx.pushSubscription.findUnique({ where: { endpointHash }, select: { sessionTokenHash: true } });
        if (endpointOwner && endpointOwner.sessionTokenHash !== session.hash) throw new ConflictException('This browser notification subscription is already linked. Reconnect this device.');
        const currentUsable = !!current && current.vapidFingerprint === config.fingerprint &&
          (!current.expiresAt || current.expiresAt > now) && !!readStoredPushSubscription(current.encryptedSubscription, current.endpointHash);
        if (!currentUsable) {
          const devices = await tx.pushSubscription.findMany({ where: { vapidFingerprint: config.fingerprint, session: { userId: session.userId, expiresAt: { gt: now } },
            OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] }, select: { endpointHash: true, encryptedSubscription: true } });
          const count = devices.filter(device => readStoredPushSubscription(device.encryptedSubscription, device.endpointHash)).length;
          if (count >= MAX_DEVICES_PER_MEMBER) throw new ConflictException('Device notification limit reached. Sign out an unused device first.');
        }
        const fields = { endpointHash, encryptedSubscription, expiresAt, vapidFingerprint: config.fingerprint };
        if (current && currentUsable && current.endpointHash === endpointHash) {
          await tx.pushSubscription.update({ where: { id: current.id }, data: fields });
        } else {
          if (current) await tx.pushSubscription.delete({ where: { id: current.id } });
          await tx.pushSubscription.create({ data: { ...fields, sessionTokenHash: session.hash } });
        }
        // The enable screen explicitly states the selected notification
        // language. Never replace a valid account preference from a device.
        const member = await tx.user.findUniqueOrThrow({ where: { id: session.userId }, select: { notificationLocale: true } });
        if (!notificationLocale.safeParse(member.notificationLocale).success) await tx.user.update({ where: { id: session.userId }, data: { notificationLocale: data.locale } });
        return { ok: true };
      });
    } catch (error) {
      if (isConflict(error)) throw new ConflictException('This browser notification subscription is already linked. Reconnect this device.');
      throw error;
    }
  }

  @Patch('subscription')
  async renew(@Body() input: unknown, @Req() req: Request) {
    const session = await this.deviceSession(req), data = read(renewInput, input);
    const config = webPushConfiguration();
    if (!config) throw new ServiceUnavailableException('Device notifications are not configured.');
    const before = endpointDigest(data.previousEndpoint), next = endpointDigest(data.subscription.endpoint);
    const expiresAt = subscriptionExpiry(data.subscription);
    const encryptedSubscription = encryptSecret(JSON.stringify(data.subscription));
    try {
      return await this.db.$transaction(async tx => {
        await this.lockSession(tx, session);
        // Only renew a previously opted-in device in this exact live session.
        // A service worker can never use renewal to transfer another device.
        const current = await tx.pushSubscription.findUnique({ where: { sessionTokenHash: session.hash } });
        const prior = current && current.endpointHash === before && current.vapidFingerprint === config.fingerprint
          ? readStoredPushSubscription(current.encryptedSubscription, current.endpointHash) : null;
        if (!current || !prior || pushSubscriptionDigest(prior) !== data.previousFingerprint) throw new ConflictException('Notification configuration changed. Reconnect this device.');
        const changed = await tx.pushSubscription.updateMany({ where: { id: current.id, endpointHash: before,
          encryptedSubscription: current.encryptedSubscription, updatedAt: current.updatedAt,
        }, data: { endpointHash: next, encryptedSubscription, expiresAt } });
        if (!changed.count) throw new ConflictException('Notification configuration changed. Reconnect this device.');
        return { ok: true };
      });
    } catch (error) {
      if (isConflict(error)) throw new ConflictException('This browser notification subscription is already linked. Reconnect this device.');
      throw error;
    }
  }

  @Delete('subscription')
  async disable(@Body() input: unknown, @Req() req: Request) {
    const session = await this.deviceSession(req), data = read(disableInput, input);
    if ('binding' in data) this.checkBinding(session, data.binding);
    if ('binding' in data && !data.endpointHash) {
      await this.db.pushSubscription.deleteMany({ where: { sessionTokenHash: session.hash } });
      return { ok: true };
    }
    // Automatic loss/rotation of a browser subscription must compare its
    // precise prior revision or key identity, not merely an endpoint URL.
    return this.db.$transaction(async tx => {
      await this.lockSession(tx, session);
      const current = await tx.pushSubscription.findUnique({ where: { sessionTokenHash: session.hash } });
      if (!current) return { ok: true };
      const matches = 'previousEndpoint' in data
        ? (() => {
          const prior = readStoredPushSubscription(current.encryptedSubscription, current.endpointHash);
          return !!prior && current.endpointHash === endpointDigest(data.previousEndpoint) && pushSubscriptionDigest(prior) === data.previousFingerprint;
        })()
        : current.endpointHash === data.endpointHash && pushDigest(current.encryptedSubscription) === data.revision;
      if (matches) await tx.pushSubscription.deleteMany({ where: { id: current.id, endpointHash: current.endpointHash,
        encryptedSubscription: current.encryptedSubscription, updatedAt: current.updatedAt } });
      return { ok: true };
    });
  }

  @Patch('preferences')
  async preferences(@Body() input: unknown, @Req() req: Request) {
    const session = await this.deviceSession(req);
    const data = read(z.strictObject({ binding, includePublications: z.boolean() }), input);
    this.checkBinding(session, data.binding);
    return this.db.$transaction(async tx => {
      await this.lockSession(tx, session);
      await tx.user.update({ where: { id: session.userId }, data: { notificationPushPublications: data.includePublications } });
      return { includePublications: data.includePublications };
    });
  }
}
