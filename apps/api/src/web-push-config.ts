import { createECDH, createHash, ECDH, type BinaryLike } from 'node:crypto';
import { isIP } from 'node:net';
import { z } from 'zod';
import type { Prisma } from './generated/prisma/client';
import { readToken, tokenHash } from './identity';
import { decryptSecret, secretEncryptionAvailable } from './secrets';

export const pushDigest = (value: BinaryLike) => createHash('sha256').update(value).digest('base64url');

export function providerEndpoint(raw: string): URL | null {
  if (raw.length > 2048 || /[\u0000-\u0020\u007f\\]|%(?:00|0[ad]|5c)/i.test(raw)) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash) return null;
    const host = url.hostname, path = url.pathname;
    // Chromium has both current /wp/ and legacy /fcm/send/ endpoints. Other
    // browser vendors supply opaque paths on narrowly allowlisted services.
    const google = host === 'fcm.googleapis.com' && /^\/(?:wp|fcm\/send)\/.+/.test(path);
    const mozilla = host === 'updates.push.services.mozilla.com' && /^\/(?:wpush|push)\/v\d+\/.+/.test(path);
    const apple = host.endsWith('.push.apple.com') && path.length > 1;
    const windows = (host === 'notify.windows.com' || host.endsWith('.notify.windows.com')) && /^\/w(?:\/|$)/.test(path);
    return google || mozilla || apple || windows ? url : null;
  } catch { return null; }
}

function keyBytes(value: string, size: number) {
  if (!/^[A-Za-z0-9_-]+={0,2}$/.test(value)) return null;
  const unpadded = value.replace(/=+$/, ''), decoded = Buffer.from(unpadded, 'base64url');
  return decoded.length === size && decoded.toString('base64url') === unpadded ? decoded : null;
}

function publicKeyBytes(value: string) {
  const bytes = keyBytes(value, 65);
  if (!bytes || bytes[0] !== 4) return null;
  try { ECDH.convertKey(bytes, 'prime256v1'); return bytes; }
  catch { return null; }
}

export const pushSubscriptionInput = z.strictObject({
  endpoint: z.string().max(2048).refine(value => !!providerEndpoint(value), 'This browser notification service is not supported.')
    .transform(value => providerEndpoint(value)!.href),
  expirationTime: z.number().finite().min(0).max(8.64e15).nullable().optional(),
  keys: z.strictObject({
    p256dh: z.string().max(90).refine(value => !!publicKeyBytes(value), 'Invalid browser notification encryption key.').transform(value => value.replace(/=+$/, '')),
    auth: z.string().max(24).refine(value => !!keyBytes(value, 16), 'Invalid browser notification authentication key.').transform(value => value.replace(/=+$/, '')),
  }),
});
export type BrowserPushSubscription = z.infer<typeof pushSubscriptionInput>;
export type WebPushConfig = { subject: string; publicKey: string; privateKey: string; fingerprint: string };

// Web Push browsers rotate endpoint and key material. The prior identity must
// match both; a delayed event for a recycled URL cannot overwrite new consent.
export function pushSubscriptionDigest(subscription: BrowserPushSubscription) {
  return pushDigest(subscription.endpoint + '\n' + subscription.keys.p256dh + '\n' + subscription.keys.auth);
}

export function readStoredPushSubscription(encrypted: string, endpointHash: string): BrowserPushSubscription | null {
  try {
    const subscription = pushSubscriptionInput.parse(JSON.parse(decryptSecret(encrypted)));
    return pushDigest(subscription.endpoint) === endpointHash ? subscription : null;
  } catch { return null; }
}


function validSubject(subject: string) {
  if (subject.length > 512) return false;
  if (/^mailto:[^@\s:]+@[^@\s]+\.[^@\s]+$/.test(subject)) return true;
  try {
    const url = new URL(subject);
    return url.protocol === 'https:' && !url.username && !url.password && !url.hash &&
      !isIP(url.hostname) && !url.hostname.startsWith('[') && url.hostname !== 'localhost' && !url.hostname.endsWith('.localhost');
  } catch { return false; }
}

// No optional delivery configuration can prevent the ordinary inbox from
// working. Only an explicit enable flag, stable encryption root and matching
// P-256 VAPID keys make push registration available.
export function webPushConfiguration(): WebPushConfig | null {
  if (process.env.WEB_PUSH_ENABLED !== 'true' || !secretEncryptionAvailable()) return null;
  const subject = process.env.WEB_PUSH_SUBJECT?.trim() ?? '';
  const pub = publicKeyBytes(process.env.WEB_PUSH_PUBLIC_KEY?.trim() ?? '');
  const priv = keyBytes(process.env.WEB_PUSH_PRIVATE_KEY?.trim() ?? '', 32);
  if (!validSubject(subject) || !pub || !priv) return null;
  try {
    const ecdh = createECDH('prime256v1');
    ecdh.setPrivateKey(priv);
    if (!ecdh.getPublicKey().equals(pub)) return null;
    const publicKey = pub.toString('base64url');
    return { subject, publicKey, privateKey: priv.toString('base64url'), fingerprint: pushDigest(publicKey) };
  } catch { return null; }
}

// Only the current enrolled account/session may expose an OS badge. The
// ordinary in-app unread count remains available without device consent.
export async function deviceBadgeEnabled(db: Pick<Prisma.TransactionClient, 'pushSubscription'>, cookie: unknown, userId: string) {
  const config = webPushConfiguration(), token = readToken(cookie);
  if (!config || !token) return false;
  const now = new Date();
  const device = await db.pushSubscription.findFirst({ where: {
    sessionTokenHash: tokenHash(token), vapidFingerprint: config.fingerprint,
    OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
    session: { userId, expiresAt: { gt: now } },
  }, select: { endpointHash: true, encryptedSubscription: true } });
  return !!device && !!readStoredPushSubscription(device.encryptedSubscription, device.endpointHash);
}
