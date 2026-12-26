import assert from 'node:assert/strict';
import { randomBytes, createECDH } from 'node:crypto';
import { test } from 'node:test';
import { generateVAPIDKeys } from 'web-push';
import { providerEndpoint, pushSubscriptionInput, webPushConfiguration } from '../src/web-push-config';
import { encryptedPushRequest, pinnedPushOptions, publicPushIp, resolvePushAddress, PushTransportError } from '../src/web-push-transport';

test('Web Push provider endpoints and recipient encryption material are narrowly validated', () => {
  const valid = [
    'https://fcm.googleapis.com/wp/fixture-token', 'https://fcm.googleapis.com/fcm/send/fixture-token',
    'https://updates.push.services.mozilla.com/wpush/v2/fixture-token',
    'https://updates.push.services.mozilla.com/wpush/v1/fixture-token',
    'https://web.push.apple.com/fixture-token',
    'https://wns2-am3p.notify.windows.com/w/?token=fictional',
  ];
  for (const url of valid) assert.equal(providerEndpoint(url)?.href, url);
  for (const url of [
    'http://web.push.apple.com/t', 'https://127.0.0.1/t', 'https://localhost/t',
    'https://web.push.apple.com.evil.test/t', 'https://web.push.apple.com@evil.test/t',
    'https://user@web.push.apple.com/t', 'https://web.push.apple.com:444/t',
    'https://web.push.apple.com/t#fragment', 'https://web.push.apple.com./t',
    'https://web.push.apple.com/%0aevil', 'https://web.push.apple.com/%5cevil',
    'https://fcm.googleapis.com/other-api', 'https://updates.push.services.mozilla.com/other',
    'https://fcm.googleapis.com/wp/../elsewhere', 'https://evil.notify.windows.com.attacker.test/w/?token=x',
  ]) assert.equal(providerEndpoint(url), null, url);
  const receiver = createECDH('prime256v1'); receiver.generateKeys();
  const p256dh = receiver.getPublicKey().toString('base64url'), auth = randomBytes(16).toString('base64url');
  const fixture={endpoint:valid[0],expirationTime:null,keys:{p256dh:p256dh+'=',auth:auth+'=='}};
  assert.deepEqual(pushSubscriptionInput.parse(fixture).keys,{p256dh,auth});
  assert.equal(pushSubscriptionInput.safeParse({...fixture,keys:{p256dh:Buffer.alloc(65,4).toString('base64url'),auth}}).success,false);
  assert.equal(pushSubscriptionInput.safeParse({...fixture,keys:{p256dh,auth:'not-a-valid-key'}}).success,false);
  assert.equal(pushSubscriptionInput.safeParse({...fixture,endpoint:'https://example.test/t'}).success,false);
});

test('DNS results must be wholly public, TLS pins the resolved address, and malformed push stays offline', async () => {
  for(const ip of ['127.0.0.1','0.0.0.0','10.1.2.3','100.64.1.2','169.254.169.254','172.16.1.2','192.168.1.2','192.0.2.1','198.18.0.1','224.0.0.1','::1','::ffff:127.0.0.1','fc00::1','fe80::1','2001:db8::1','2002::1','3fff::1']) assert.equal(publicPushIp(ip),false,ip);
  assert.equal(publicPushIp('1.1.1.1'),true);assert.equal(publicPushIp('2606:4700:4700::1111'),true);
  const fakeResolve=async()=>[{address:'2606:4700:4700::1111',family:6},{address:'1.1.1.1',family:4}];
  assert.deepEqual(await resolvePushAddress('web.push.apple.com',fakeResolve),{address:'1.1.1.1',family:4});
  await assert.rejects(resolvePushAddress('web.push.apple.com',async()=>[{address:'1.1.1.1',family:4},{address:'10.1.2.3',family:4}]),(error: unknown)=>error instanceof PushTransportError&&error.code==='unsafe_dns_address'&&!error.retryable);
  await assert.rejects(resolvePushAddress('web.push.apple.com',async()=>{throw new Error('DNS private failure detail');}),(error: unknown)=>error instanceof PushTransportError&&error.code==='dns_unavailable'&&error.retryable);
  const endpoint=new URL('https://web.push.apple.com/fictional-endpoint?x=fixture');
  const options=pinnedPushOptions(endpoint,'1.1.1.1',{'Content-Type':'application/octet-stream'});
  assert.equal(options.hostname,'1.1.1.1');assert.equal(options.servername,'web.push.apple.com');assert.equal(options.path,'/fictional-endpoint?x=fixture');
  assert.equal(options.method,'POST');assert.equal(options.agent,false);assert.equal(options.rejectUnauthorized,true);
  assert.throws(()=>pinnedPushOptions(endpoint,'127.0.0.1',{}),/unsafe_dns_address/);
});

test('VAPID is explicit, matched and encrypted by the real RFC library without a provider request', t => {
  const envKeys=['WEB_PUSH_ENABLED','WEB_PUSH_PUBLIC_KEY','WEB_PUSH_PRIVATE_KEY','WEB_PUSH_SUBJECT','INTEGRATION_ENCRYPTION_KEY'] as const;
  const previous=Object.fromEntries(envKeys.map(key=>[key,process.env[key]]));
  t.after(()=>{for(const key of envKeys) {if(previous[key]===undefined) delete process.env[key];else process.env[key]=previous[key];}});
  const vapid = generateVAPIDKeys();
  process.env.INTEGRATION_ENCRYPTION_KEY=randomBytes(32).toString('hex');
  process.env.WEB_PUSH_PUBLIC_KEY=vapid.publicKey;process.env.WEB_PUSH_PRIVATE_KEY=vapid.privateKey;process.env.WEB_PUSH_SUBJECT='mailto:fixture@example.test';
  process.env.WEB_PUSH_ENABLED='false';assert.equal(webPushConfiguration(),null);
  process.env.WEB_PUSH_ENABLED='true';
  process.env.WEB_PUSH_PRIVATE_KEY=generateVAPIDKeys().privateKey;assert.equal(webPushConfiguration(),null);
  process.env.WEB_PUSH_PRIVATE_KEY=vapid.privateKey;
  process.env.WEB_PUSH_SUBJECT='https://localhost';assert.equal(webPushConfiguration(),null);
  process.env.WEB_PUSH_SUBJECT='mailto:fixture@example.test';
  const config=webPushConfiguration();
  assert.ok(config);assert.equal(config.publicKey,vapid.publicKey);
  const receiver=createECDH('prime256v1');receiver.generateKeys();
  const sub=pushSubscriptionInput.parse({endpoint:'https://fcm.googleapis.com/wp/fictional-fixture',keys:{p256dh:receiver.getPublicKey().toString('base64url'),auth:randomBytes(16).toString('base64url')}});
  const payload={body:'A synthetic encrypted fixture'};
  const encrypted=encryptedPushRequest(sub,payload,config,60,'normal','fixture-topic');
  assert.ok(encrypted.body.length>0&&encrypted.body.length<4096);
  assert.ok(!encrypted.body.includes(Buffer.from(payload.body)));
  assert.equal(encrypted.endpoint.href,sub.endpoint);
  assert.ok(Object.entries(encrypted.headers).some(([key,value])=>key.toLowerCase()==='content-encoding'&&value==='aes128gcm'));
  assert.throws(()=>encryptedPushRequest(sub,{body:'x'.repeat(3000)},config,60,'normal','fixture-topic'),/invalid_encryption_request/);
});
