import { Injectable } from '@nestjs/common';
import { lookup } from 'node:dns/promises';
import type { LookupAddress } from 'node:dns';
import { request, type RequestOptions } from 'node:https';
import { BlockList, isIP } from 'node:net';
import { checkServerIdentity } from 'node:tls';
import { generateRequestDetails, type Urgency } from 'web-push';
import { providerEndpoint, type BrowserPushSubscription, type WebPushConfig } from './web-push-config';

const v4Blocked = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0',8], ['10.0.0.0',8], ['100.64.0.0',10], ['127.0.0.0',8],
  ['169.254.0.0',16], ['172.16.0.0',12], ['192.0.0.0',24], ['192.0.2.0',24],
  ['192.88.99.0',24], ['192.168.0.0',16], ['198.18.0.0',15], ['198.51.100.0',24],
  ['203.0.113.0',24], ['224.0.0.0',3],
] as const) v4Blocked.addSubnet(network, prefix, 'ipv4');
const v6Global = new BlockList();
v6Global.addSubnet('2000::', 3, 'ipv6');
const v6Blocked = new BlockList();
for (const [network, prefix] of [['2001::',23], ['2001:db8::',32], ['2002::',16], ['3fff::',20]] as const) v6Blocked.addSubnet(network, prefix, 'ipv6');

export function publicPushIp(address: string) {
  const family = isIP(address);
  return family === 4 ? !v4Blocked.check(address, 'ipv4') :
    family === 6 && v6Global.check(address, 'ipv6') && !v6Blocked.check(address, 'ipv6');
}

export class PushTransportError extends Error {
  constructor(readonly code: string, readonly retryable: boolean) { super(code); }
}

type ResolveHost = (host: string) => Promise<LookupAddress[]>;
export async function resolvePushAddress(host: string, resolver: ResolveHost = host => lookup(host, { all: true, verbatim: true })) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let addresses: LookupAddress[];
  try {
    addresses = await Promise.race([
      resolver(host),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('DNS timeout')), 4000); }),
    ]);
  } catch { throw new PushTransportError('dns_unavailable', true); }
  finally { if (timer) clearTimeout(timer); }
  if (!addresses.length) throw new PushTransportError('dns_unavailable', true);
  if (addresses.some(answer => isIP(answer.address) !== answer.family || !publicPushIp(answer.address))) throw new PushTransportError('unsafe_dns_address', false);
  return addresses.find(answer => answer.family === 4) ?? addresses[0];
}

export function encryptedPushRequest(subscription: BrowserPushSubscription, payload: object, config: WebPushConfig, ttl: number, urgency: Urgency, topic: string) {
  const endpoint = providerEndpoint(subscription.endpoint);
  if (!endpoint) throw new PushTransportError('unsupported_provider', false);
  // Library implements RFC 8291/8292; never log its raw errors, which can
  // contain subscription credentials or provider URLs.
  try {
    const message = JSON.stringify(payload);
    if (Buffer.byteLength(message) > 2048) throw new Error('Payload bounds');
    const details = generateRequestDetails({ ...subscription, endpoint: endpoint.href }, message, {
      contentEncoding: 'aes128gcm', vapidDetails: config, TTL: ttl, urgency, topic,
    });
    if (!details.body || details.body.length > 4096 || details.endpoint !== endpoint.href) throw new Error('Request bounds');
    return { endpoint, headers: details.headers, body: details.body };
  } catch { throw new PushTransportError('invalid_encryption_request', false); }
}

// Connect to the exact public address just resolved, while authenticating
// the original vendor hostname via SNI and certificate validation. Never
// hand a user-supplied URL to a redirect-following or proxy HTTP client.
export function pinnedPushOptions(endpoint: URL, address: string, headers: RequestOptions['headers']): RequestOptions {
  if (!providerEndpoint(endpoint.href) || !publicPushIp(address)) throw new PushTransportError('unsafe_dns_address', false);
  return {
    hostname: address, port: 443, servername: endpoint.hostname,
    path: endpoint.pathname + endpoint.search, method: 'POST',
    headers: { ...headers, Host: endpoint.host }, agent: false, rejectUnauthorized: true,
    checkServerIdentity: (_, cert) => checkServerIdentity(endpoint.hostname, cert),
    signal: AbortSignal.timeout(10_000),
  };
}

type PushResult = { status: number; retryAfter?: string };
@Injectable()
export class WebPushTransport {
  async send(subscription: BrowserPushSubscription, payload: object, config: WebPushConfig, ttl: number, urgency: Urgency, topic: string): Promise<PushResult> {
    const encrypted = encryptedPushRequest(subscription, payload, config, ttl, urgency, topic);
    const address = await resolvePushAddress(encrypted.endpoint.hostname);
    const options = pinnedPushOptions(encrypted.endpoint, address.address, encrypted.headers);
    return new Promise((resolve, reject) => {
      const req = request(options, response => {
        const retryAfter = response.headers['retry-after'];
        response.on('error', () => undefined);
        // Only the status and bounded Retry-After matter; discard bodies,
        // which could echo confidential URLs or contain unbounded data.
        const status = response.statusCode;
        if (!status) reject(new PushTransportError('provider_unavailable', true));
        else resolve({ status, retryAfter: typeof retryAfter === 'string' ? retryAfter.slice(0, 120) : undefined });
        response.destroy();
      });
      req.once('error', error => {
        const code = (error as NodeJS.ErrnoException).code ?? '';
        const invalidCertificate = /^(?:ERR_TLS_CERT_|CERT_|UNABLE_TO_VERIFY_|UNABLE_TO_GET_ISSUER_|SELF_SIGNED_|DEPTH_ZERO_SELF_SIGNED_)/.test(code);
        reject(new PushTransportError(invalidCertificate ? 'tls_verification_failed' : 'provider_unavailable', !invalidCertificate));
      });
      req.end(encrypted.body);
    });
  }
}
