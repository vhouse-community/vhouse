import 'reflect-metadata';
import assert from 'node:assert/strict';
import { createECDH, randomBytes } from 'node:crypto';
import { test, type TestContext } from 'node:test';
import { createApp } from '../src/app';
import { Database } from '../src/database';
import { decryptSecret } from '../src/secrets';
import { tokenHash } from '../src/identity';
import { pushDigest, pushSubscriptionDigest, webPushConfiguration } from '../src/web-push-config';
import { startTestApp } from './test-app';
import { registerAccount, verificationMailbox } from './auth-helpers';

function syntheticPush(endpointSuffix = randomBytes(8).toString('hex')) {
  const ecdh = createECDH('prime256v1'); ecdh.generateKeys();
  return { endpoint: 'https://fcm.googleapis.com/wp/fixture-' + endpointSuffix, expirationTime: null,
    keys: { p256dh: ecdh.getPublicKey().toString('base64url'), auth: randomBytes(16).toString('base64url') } };
}

async function fixture(t: TestContext) {
  const env = { ...process.env };
  const keys = createECDH('prime256v1'); keys.generateKeys();
  Object.assign(process.env, {
    NODE_ENV: 'test', WEB_PUSH_ENABLED: 'true', WEB_PUSH_SUBJECT: 'mailto:fixture@example.test',
    WEB_PUSH_PUBLIC_KEY: keys.getPublicKey().toString('base64url'), WEB_PUSH_PRIVATE_KEY: Buffer.from(keys.getPrivateKey('hex').padStart(64,'0'),'hex').toString('base64url'),
    INTEGRATION_ENCRYPTION_KEY: randomBytes(32).toString('hex'),
  });
  t.after(() => {
    for (const key of Object.keys(process.env)) if (!(key in env)) delete process.env[key];
    Object.assign(process.env, env);
  });
  const postgres = process.env.VHOUSE_PUSH_TEST_POSTGRES;
  let running;
  if (!postgres) running = await startTestApp(t);
  else {
    const url = new URL(postgres);
    if (url.protocol !== 'postgresql:' || url.hostname !== '127.0.0.1' ||
        !/^\/vhouse_review_[a-z0-9_]+$/.test(url.pathname) || url.search || url.hash) {
      throw new Error('Use a fresh disposable loopback vhouse_review_* PostgreSQL database.');
    }
    process.env.DATABASE_URL = postgres; process.env.APP_ORIGIN = 'http://localhost:3000';
    const app = await createApp(false);
    t.after(() => app.close());
    await app.listen(0, '127.0.0.1');
    running = { app, base: await app.getUrl() };
  }
  const { app, base } = running, db = app.get(Database);
  const mailbox = verificationMailbox(t);
  async function request(path: string, method = 'GET', body?: unknown, cookie = '', headers: Record<string,string> = {}) {
    return fetch(base + path, { method, headers: { 'Content-Type': 'application/json', Cookie: cookie, ...headers },
      body: body === undefined ? undefined : JSON.stringify(body) });
  }
  async function member(handle: string) {
    const cookie = await registerAccount(mailbox, (path, body) => request(path, 'POST', body), {
      email: handle + '@example.test', handle, name: 'Synthetic ' + handle, password: 'test-password-123',
    });
    return { cookie, id: (await db.user.findUniqueOrThrow({ where: { handle }, select: { id: true } })).id, handle };
  }
  async function extraSession(userId: string) {
    const raw = randomBytes(32).toString('hex');
    const hash = tokenHash(raw);
    await db.session.create({ data: { tokenHash: hash, userId, expiresAt: new Date(Date.now() + 14 * 86400000) } });
    return { cookie: 'vhouse_session=' + raw, hash };
  }
  const basePath = '/hub/notification-push';
  async function status(cookie: string) {
    const response = await request(basePath, 'GET', undefined, cookie);
    assert.equal(response.status, 200);
    return await response.json();
  }
  async function enable(cookie: string, subscription = syntheticPush(), locale = 'en') {
    const state = await status(cookie);
    return request(basePath + '/subscription', 'PUT', { binding: state.binding, publicKey: state.publicKey, subscription, locale }, cookie);
  }
  return { request, member, extraSession, status, enable, db, basePath, config: webPushConfiguration()! };
}

test('Web Push enrollment is explicit, encrypted, session-bound, and bounded', {timeout: 90000}, async t => {
  const { request, member, extraSession, status, enable, db, basePath, config } = await fixture(t);
  const maker = await member('push-settings-maker'), other = await member('push-settings-other');
  const second = await extraSession(maker.id);
  assert.equal((await request(basePath)).status, 401);
  assert.equal((await request(basePath, 'GET', undefined, '', {Authorization:'Bearer fixture-token'})).status, 401);
  const first = await status(maker.cookie);
  assert.equal(first.configured, true); assert.equal(first.device, null); assert.equal(first.locale, null);
  assert.equal(first.includePublications, false);
  assert.equal((await (await request('/hub/notifications/unread-count','GET',undefined,maker.cookie)).json()).badgeEnabled,false);
  const subscription = syntheticPush('first-device');
  const body = { binding: first.binding, publicKey: config.publicKey, subscription, locale: 'fa' };
  assert.equal((await request(basePath+'/subscription','PUT',body,other.cookie)).status,409,'An old permission sheet cannot enroll the next account');
  assert.equal((await request(basePath+'/subscription','PUT',body,maker.cookie,{Origin:'https://evil.example.test'})).status,403);
  assert.equal((await request(basePath+'/subscription','PUT',{...body,locale:'xx'},maker.cookie)).status,400);
  assert.equal((await request(basePath+'/subscription','PUT',{...body,subscription:{...subscription,endpoint:'https://127.0.0.1/wp/unsafe'}},maker.cookie)).status,400);
  assert.equal((await request(basePath+'/subscription','PUT',{...body,subscription:{...subscription,expirationTime:1}},maker.cookie)).status,400);
  assert.equal((await request(basePath+'/subscription','PUT',{...body,publicKey:'invalid-key'},maker.cookie)).status,409);
  process.env.WEB_PUSH_ENABLED='false';
  assert.equal((await status(maker.cookie)).configured,false);
  assert.equal((await request(basePath+'/subscription','PUT',body,maker.cookie)).status,503);
  process.env.WEB_PUSH_ENABLED='true';
  assert.equal((await request(basePath+'/subscription','PUT',body,maker.cookie)).status,200);
  const enrolled=await status(maker.cookie);
  assert.equal(enrolled.locale,'fa');assert.equal(enrolled.device.active,true);
  assert.equal((await (await request('/hub/notifications/unread-count','GET',undefined,maker.cookie)).json()).badgeEnabled,true);
  assert.equal(enrolled.device.endpointHash,pushDigest(subscription.endpoint));
  assert.equal(enrolled.device.subscriptionFingerprint,pushSubscriptionDigest(subscription));
  assert.ok(!JSON.stringify(enrolled).includes(subscription.endpoint));
  assert.ok(!JSON.stringify(enrolled).includes(subscription.keys.auth));
  assert.ok(!JSON.stringify(enrolled).includes(config.privateKey));
  const stored=await db.pushSubscription.findUniqueOrThrow({where:{endpointHash:enrolled.device.endpointHash}});
  assert.ok(!JSON.stringify(stored).includes(subscription.endpoint));
  assert.deepEqual(JSON.parse(decryptSecret(stored.encryptedSubscription)),subscription);
  assert.equal((await enable(other.cookie,subscription)).status,409,'A provider endpoint never transfers between accounts');
  assert.equal((await enable(second.cookie,subscription)).status,409,'A provider endpoint never transfers between sessions');
  const secondSubscription=syntheticPush('second-device');
  assert.equal((await enable(second.cookie,secondSubscription,'ru')).status,200);
  assert.equal((await status(second.cookie)).locale,'fa','Enabling a second device does not override explicit account language');
  assert.equal((await request(basePath+'/preferences','PATCH',{binding:first.binding,includePublications:true},maker.cookie)).status,200);
  assert.equal((await status(second.cookie)).includePublications,true);
  const renewed=syntheticPush('renewed-device');
  assert.equal((await request(basePath+'/subscription','PATCH',{previousEndpoint:subscription.endpoint,previousFingerprint:pushSubscriptionDigest(subscription),subscription:renewed},other.cookie)).status,409);
  assert.equal((await request(basePath+'/subscription','PATCH',{previousEndpoint:subscription.endpoint,previousFingerprint:pushSubscriptionDigest(subscription),subscription:secondSubscription},maker.cookie)).status,409);
  assert.equal((await request(basePath+'/subscription','PATCH',{previousEndpoint:subscription.endpoint,previousFingerprint:pushSubscriptionDigest(subscription),subscription:renewed},maker.cookie)).status,200);
  assert.equal((await status(maker.cookie)).device.endpointHash,pushDigest(renewed.endpoint));
  assert.equal((await request(basePath+'/subscription','DELETE',{previousEndpoint:subscription.endpoint,previousFingerprint:pushSubscriptionDigest(subscription)},maker.cookie)).status,200);
  assert.equal((await status(maker.cookie)).device.active,true,'A delayed unsubscribe must not revoke the newly rotated endpoint');
  assert.equal((await request(basePath+'/subscription','DELETE',{binding:first.binding,endpointHash:pushDigest(subscription.endpoint),revision:enrolled.device.revision},maker.cookie)).status,200);
  assert.equal((await status(maker.cookie)).device.active,true,'Stale status-based cleanup must not revoke a rotated endpoint');
  const oldRevision=await status(maker.cookie);
  const recycled={...syntheticPush('same-url-new-keys'),endpoint:renewed.endpoint};
  assert.equal((await request(basePath+'/subscription','PATCH',{previousEndpoint:renewed.endpoint,previousFingerprint:pushSubscriptionDigest(renewed),subscription:recycled},maker.cookie)).status,200);
  assert.equal((await request(basePath+'/subscription','PATCH',{previousEndpoint:renewed.endpoint,previousFingerprint:pushSubscriptionDigest(renewed),subscription:subscription},maker.cookie)).status,409);
  assert.equal((await request(basePath+'/subscription','DELETE',{previousEndpoint:renewed.endpoint,previousFingerprint:pushSubscriptionDigest(renewed)},maker.cookie)).status,200);
  assert.equal((await request(basePath+'/subscription','DELETE',{binding:first.binding,endpointHash:pushDigest(renewed.endpoint),revision:oldRevision.device.revision},maker.cookie)).status,200);
  assert.equal((await status(maker.cookie)).device.active,true,'A recycled URL with new keys survives old rotation/revocation and stale status');

  assert.equal((await request('/auth/logout','POST',undefined,maker.cookie)).status,204);
  assert.equal((await status(second.cookie)).device.active,true,'Logout only revokes the current device');
  assert.equal(await db.pushSubscription.count({where:{endpointHash:pushDigest(renewed.endpoint)}}),0);
  // A login in an existing browser replaces its old cookie and cascades
  // enrollment. Reauthentication requires new explicit device consent.
  const changed=await request('/auth/login','POST',{email:'push-settings-other@example.test',password:'test-password-123'},second.cookie);
  assert.equal(changed.status,200);
  const replacedCookie=changed.headers.getSetCookie()[0].split(';')[0];
  assert.equal((await status(replacedCookie)).device,null);
  assert.equal((await (await request('/hub/notifications/unread-count','GET',undefined,replacedCookie)).json()).badgeEnabled,false);
  assert.equal(await db.pushSubscription.count({where:{endpointHash:pushDigest(secondSubscription.endpoint)}}),0);
  assert.equal((await request(basePath+'/subscription','PUT',{...body,binding:first.binding},replacedCookie)).status,409);

  // Test the account cap under two simultaneous enrollments. Session rows
  // stand in for separate already-authenticated synthetic devices.
  const devices=await Promise.all(Array.from({length:11},()=>extraSession(maker.id)));
  for(const device of devices.slice(0,9)) assert.equal((await enable(device.cookie)).status,200);
  const simultaneous=await Promise.all(devices.slice(9).map(device=>enable(device.cookie)));
  assert.deepEqual(simultaneous.map(response=>response.status).sort(),[200,409]);
  assert.equal(await db.pushSubscription.count({where:{session:{userId:maker.id}}}),10);
  const active=devices[9+(simultaneous[0].status===200?0:1)];
  const activeState=await status(active.cookie);
  assert.equal((await request(basePath+'/subscription','DELETE',{binding:activeState.binding},active.cookie)).status,200);
  assert.equal(await db.pushSubscription.count({where:{session:{userId:maker.id}}}),9);
  const previous = await db.pushSubscription.findFirstOrThrow({where:{sessionTokenHash:devices[0].hash}});
  const previousPayload=JSON.parse(decryptSecret(previous.encryptedSubscription));
  await db.pushSubscription.update({where:{id:previous.id},data:{expiresAt:new Date(Date.now()-1000)}});
  assert.equal((await status(devices[0].cookie)).device.active,false);
  assert.equal((await enable(devices[0].cookie,previousPayload)).status,200);
  assert.notEqual((await db.pushSubscription.findUniqueOrThrow({where:{sessionTokenHash:devices[0].hash}})).id,previous.id,
    'Renewing an expired enrollment must start a new consent window, not replay old events');
  const rotatedKeys=createECDH('prime256v1');rotatedKeys.generateKeys();
  process.env.WEB_PUSH_PUBLIC_KEY=rotatedKeys.getPublicKey().toString('base64url');
  process.env.WEB_PUSH_PRIVATE_KEY=Buffer.from(rotatedKeys.getPrivateKey('hex').padStart(64,'0'),'hex').toString('base64url');
  const rotatedConfig=webPushConfiguration()!;
  assert.equal((await status(devices[0].cookie)).device.active,false);
  const newDevice=await extraSession(maker.id);
  assert.equal((await enable(newDevice.cookie)).status,200);
  assert.equal(await db.pushSubscription.count({where:{session:{userId:maker.id},vapidFingerprint:rotatedConfig.fingerprint}}),1,
    'Inactive old VAPID subscriptions cannot exhaust the active device cap');

});

import { WebPushWorker, nextPushAttempt } from '../src/web-push-worker';
import { PushTransportError, type WebPushTransport } from '../src/web-push-transport';
import { formatPushPayload, type NotificationKind, type NotificationLocale } from '../src/notifications';

test('durable push fanout, localized privacy and retry recovery', {timeout: 90000}, async t => {
  const { request, member, extraSession, status, enable, db, basePath, config } = await fixture(t);
  const owner = await member('push-event-owner'), peer = await member('push-event-peer'), collaborator = await member('push-event-collaborator');
  const second = await extraSession(owner.id);
  const calls: Parameters<WebPushTransport['send']>[] = [];
  let respond: WebPushTransport['send'] = async () => ({status:201});
  const transport: WebPushTransport = {send:async (...args)=>{calls.push(args);return respond(...args);}};
  const worker = new WebPushWorker(db, transport), another = new WebPushWorker(db, transport);
  const dm = async (recipient=owner.handle) => {
    const response = await request('/hub/messages','POST',{handle:recipient,body:'PRIVATE_SYNTHETIC_BODY_DO_NOT_INCLUDE'},peer.cookie);
    assert.equal(response.status,201);
    const message=await response.json();
    return db.notification.findFirstOrThrow({where:{eventKey:'message:'+message.id}});
  };
  const jobs = (id:string) => db.notificationPushDelivery.findMany({where:{notificationId:id},orderBy:{subscriptionId:'asc'}});
  const old = await dm();
  assert.equal(old.pushPending,true);
  await db.notification.update({where:{id:old.id},data:{createdAt:new Date(Date.now()-10000)}});
  const sub1=syntheticPush('worker-one'), sub2=syntheticPush('worker-two'), sub3=syntheticPush('worker-collaborator');
  assert.equal((await enable(owner.cookie,sub1,'fa')).status,200);
  assert.equal((await enable(second.cookie,sub2,'ru')).status,200);
  assert.equal((await enable(collaborator.cookie,sub3,'en')).status,200);
  assert.equal(await worker.fanout(old.id,new Date(),config),0,'Enrollment must not backfill old notifications');
  assert.equal((await jobs(old.id)).length,0);
  const legacy=await db.notification.create({data:{userId:owner.id,text:'Legacy',href:'/dashboard'}});
  assert.equal(legacy.pushPending,false);
  assert.equal(await worker.fanout(legacy.id,new Date(),config),0);
  // Avoid equal millisecond times in the synthetic fixture. The real strict
  // enrollment cutoff deliberately favors no retroactive alerts.
  await db.pushSubscription.updateMany({where:{session:{userId:{in:[owner.id,collaborator.id]}}},data:{createdAt:new Date(Date.now()-1000)}});
  const direct=await dm();
  assert.equal(direct.pushPending,true);assert.equal((await jobs(direct.id)).length,0);
  await request('/hub/notification-settings','PATCH',{locale:'ru'},owner.cookie);
  const firstFanout=await Promise.all([worker.fanout(direct.id,new Date(),config),another.fanout(direct.id,new Date(),config)]);
  assert.equal(firstFanout.reduce((a,b)=>a+b),2);assert.equal((await jobs(direct.id)).length,2);
  assert.equal((await db.notification.findUniqueOrThrow({where:{id:direct.id}})).pushPending,false);
  assert.equal(await worker.fanout(direct.id,new Date(),config),0,'Restart cannot duplicate committed fanout');
  const directJobs=await jobs(direct.id);
  const now=new Date(Date.now()+1000);
  const results=await Promise.all([worker.deliver(directJobs[0].id,now,config),another.deliver(directJobs[0].id,now,config)]);
  assert.deepEqual(results.sort((a,b)=>String(a).localeCompare(String(b))),['accepted',null]);
  assert.equal(calls.length,1);assert.equal(await worker.deliver(directJobs[1].id,now,config),'accepted');
  assert.equal(calls.length,2);assert.equal(calls[0][5],calls[1][5],'Stable provider topic for the same event');
  const payload = calls[0][1];
  assert.equal((payload as {locale:string}).locale,'ru','The worker uses the current recipient language at send time');
  assert.equal((payload as {title:string}).title,'Новое сообщение');
  assert.equal((payload as {href:string}).href,'/ru/notifications#notification-'+direct.id);
  for(const secret of ['PRIVATE_SYNTHETIC_BODY_DO_NOT_INCLUDE',peer.handle,owner.handle,owner.id,collaborator.id]) assert.ok(!JSON.stringify(payload).includes(secret));
  assert.ok(calls.every(call=>call[3]>0&&call[3]<=3600));
  assert.ok((await jobs(direct.id)).every(job=>job.status==='accepted'&&job.attempts===1));
  assert.equal(await worker.deliver(directJobs[0].id,now,config),null,'Provider accepted is terminal, not a claim of delivery');

  const read=await dm();
  await worker.fanout(read.id,now,config);
  await request('/hub/notifications/'+read.id,'PATCH',{accountId:owner.id},owner.cookie);
  const beforeSkip=calls.length;
  for(const job of await jobs(read.id)) assert.equal(await worker.deliver(job.id,now,config),'skipped');
  assert.equal(calls.length,beforeSkip);
  const messageRead=await dm();
  await worker.fanout(messageRead.id,now,config);
  await request('/hub/messages/'+messageRead.eventKey!.slice(8),'PATCH',{},owner.cookie);
  for(const job of await jobs(messageRead.id)) assert.equal(await worker.deliver(job.id,now,config),'skipped');
  assert.equal(calls.length,beforeSkip);

  // Deterministically revoke a notice while the worker is resolving its
  // resource. The final live eligibility query must prevent provider contact.
  const racing=await dm();
  await worker.fanout(racing.id,now,config);
  const beforeRace=calls.length;
  const racingDb={
    notificationPushDelivery:db.notificationPushDelivery,
    pushSubscription:db.pushSubscription,
    message:{findFirst:async(args:Parameters<typeof db.message.findFirst>[0])=>{
      const message=await db.message.findFirst(args);
      await db.notification.update({where:{id:racing.id},data:{read:true}});
      return message;
    }},
  } as unknown as Database;
  const racingWorker=new WebPushWorker(racingDb,transport);
  assert.equal(await racingWorker.deliver((await jobs(racing.id))[0].id,now,config),'skipped');
  assert.equal(calls.length,beforeRace,'Revocation during relevance lookup must be observed before transport');
  for(const job of await jobs(racing.id))if(job.status==='queued')assert.equal(await worker.deliver(job.id,now,config),'skipped');

  // Failed fanout rolls back its own marker but not the already committed
  // direct message or inbox entry. Restart retries the complete transfer.
  const interrupted=await dm();
  const postgres=Boolean(process.env.VHOUSE_PUSH_TEST_POSTGRES);
  if(postgres){
    await db.$executeRawUnsafe("CREATE FUNCTION push_fixture_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'synthetic failure'; END; $$");
    await db.$executeRawUnsafe('CREATE TRIGGER push_fixture_failure BEFORE INSERT ON "NotificationPushDelivery" FOR EACH ROW EXECUTE FUNCTION push_fixture_failure()');
  }else await db.$executeRawUnsafe("CREATE TRIGGER push_fixture_failure BEFORE INSERT ON \"NotificationPushDelivery\" BEGIN SELECT RAISE(ABORT, 'synthetic failure'); END");
  try{
    await assert.rejects(worker.fanout(interrupted.id,now,config));
    assert.equal((await db.notification.findUniqueOrThrow({where:{id:interrupted.id}})).pushPending,true);
    assert.equal((await jobs(interrupted.id)).length,0);
    assert.ok(await db.message.findUnique({where:{id:interrupted.eventKey!.slice(8)}}));
  }finally{
    await db.$executeRawUnsafe(postgres?'DROP TRIGGER push_fixture_failure ON "NotificationPushDelivery"':'DROP TRIGGER push_fixture_failure');
    if(postgres)await db.$executeRawUnsafe('DROP FUNCTION push_fixture_failure()');
  }
  assert.equal(await worker.fanout(interrupted.id,now,config),2);
  const recovery=(await jobs(interrupted.id))[0];
  // A crashed worker's elapsed lease is safe to reclaim; provider accepted
  // with a lost response may be resent under the identical collapse tag.
  await db.notificationPushDelivery.update({where:{id:recovery.id},data:{status:'sending',attempts:1,nextAttemptAt:new Date(now.getTime()-1)}});
  respond=async()=>({status:429,retryAfter:'90'});
  // Retry-After starts at the later of the claim and provider response.
  // Keep the synthetic claim ahead of wall time for the test's entire timeout.
  const retryClaim = new Date(Date.now() + 90_000);
  assert.equal(await worker.deliver(recovery.id,retryClaim,config),'retried');
  const waiting=await db.notificationPushDelivery.findUniqueOrThrow({where:{id:recovery.id}});
  assert.equal(waiting.attempts,2);assert.equal(waiting.nextAttemptAt.getTime(),retryClaim.getTime()+90000);
  assert.equal(await worker.deliver(recovery.id,retryClaim,config),null);
  respond=async()=>{throw new PushTransportError('provider_unavailable',true);};
  assert.equal(await worker.deliver(recovery.id,waiting.nextAttemptAt,config),'retried');
  const again=await db.notificationPushDelivery.findUniqueOrThrow({where:{id:recovery.id}});
  respond=async()=>({status:503,retryAfter:new Date(again.nextAttemptAt.getTime()+360000).toUTCString()});
  assert.equal(await worker.deliver(recovery.id,again.nextAttemptAt,config),'retried');
  const finalTry=await db.notificationPushDelivery.findUniqueOrThrow({where:{id:recovery.id}});
  respond=async()=>({status:503});
  assert.equal(await worker.deliver(recovery.id,finalTry.nextAttemptAt,config),'failed');
  assert.equal((await db.notificationPushDelivery.findUniqueOrThrow({where:{id:recovery.id}})).attempts,5);
  const retryOther=(await jobs(interrupted.id))[1];
  respond=async()=>({status:429,retryAfter:'999999999999999999999999'});
  assert.equal(await worker.deliver(retryOther.id,now,config),'expired');
  assert.equal(nextPushAttempt(now,1,'90').getTime(),now.getTime()+90000);

  // Following publications require separate quiet-by-default account consent.
  await request('/hub/makers/'+peer.handle+'/follow','PUT',{active:true},owner.cookie);
  const publish=async(title:string)=>{
    const response=await request('/posts','POST',{kind:'discussion',title,body:'Synthetic public publication fixture.'},peer.cookie);
    assert.equal(response.status,201);
    return db.notification.findFirstOrThrow({where:{userId:owner.id,eventKey:'post:'+(await response.json()).id}});
  };
  const quiet=await publish('Quiet publication');assert.equal(quiet.pushPending,false);
  const state=await status(owner.cookie);
  await request(basePath+'/preferences','PATCH',{binding:state.binding,includePublications:true},owner.cookie);
  const allowed=await publish('Enabled publication');assert.equal(allowed.pushPending,true);
  await worker.fanout(allowed.id,now,config);
  await request(basePath+'/preferences','PATCH',{binding:state.binding,includePublications:false},owner.cookie);
  for(const job of await jobs(allowed.id)) assert.equal(await worker.deliver(job.id,now,config),'skipped');

  const project=await db.project.create({data:{slug:'push-test-project',name:'PRIVATE_FIXTURE_TITLE',tagline:'Synthetic',description:'Synthetic project',category:'dev',stage:'building',website:'',art:'code',tags:[],makerId:owner.id,coOwners:{connect:{id:collaborator.id}}}});
  const publicFeedback=await request('/posts','POST',{kind:'help',projectSlug:project.slug,title:'Synthetic feedback',body:'A synthetic public question about a project.'},peer.cookie);
  assert.equal(publicFeedback.status,201);
  const postId=(await publicFeedback.json()).id;
  const notices=await db.notification.findMany({where:{eventKey:'post:'+postId}});
  assert.equal(notices.length,2);
  for(const notice of notices){assert.equal(notice.kind,'project_feedback');await worker.fanout(notice.id,now,config);}
  await db.project.update({where:{id:project.id},data:{coOwners:{disconnect:{id:collaborator.id}}}});
  const coOwnerNotice=notices.find(notice=>notice.userId===collaborator.id)!;
  assert.equal(await worker.deliver((await jobs(coOwnerNotice.id))[0].id,now,config),'skipped');
  await db.post.update({where:{id:postId},data:{hidden:true}});
  const ownerNotice=notices.find(notice=>notice.userId===owner.id)!;
  for(const job of await jobs(ownerNotice.id)) assert.equal(await worker.deliver(job.id,now,config),'skipped');

  // An expired response for a rotated endpoint is not allowed to delete
  // the replacement. A confirmed 410 for the still-current endpoint is.
  const retired=await dm();
  await worker.fanout(retired.id,now,config);
  const firstDevice=await db.pushSubscription.findUniqueOrThrow({where:{endpointHash:pushDigest(sub1.endpoint)}});
  const rotateJob=(await jobs(retired.id)).find(job=>job.subscriptionId===firstDevice.id)!;
  const replaced=syntheticPush('worker-rotated');
  respond=async()=> {
    assert.equal((await request(basePath+'/subscription','PATCH',{previousEndpoint:sub1.endpoint,previousFingerprint:pushSubscriptionDigest(sub1),subscription:replaced},owner.cookie)).status,200);
    return {status:410};
  };
  assert.equal(await worker.deliver(rotateJob.id,now,config),'failed');
  assert.equal((await status(owner.cookie)).device.endpointHash,pushDigest(replaced.endpoint));
  const otherJob=(await jobs(retired.id)).find(job=>job.subscriptionId!==firstDevice.id)!;
  respond=async()=>({status:410});
  assert.equal(await worker.deliver(otherJob.id,now,config),'failed');
  assert.equal((await status(second.cookie)).device,null);

  // A VAPID key can remain the same while the configured encryption root
  // no longer decrypts a stored subscription. Retire the unusable device,
  // not every subscription or repeatedly send broken jobs.
  const extra=await extraSession(collaborator.id), unusable=syntheticPush('unusable-device');
  assert.equal((await enable(extra.cookie,unusable)).status,200);
  await db.pushSubscription.update({where:{endpointHash:pushDigest(unusable.endpoint)},data:{createdAt:new Date(Date.now()-1000)}});
  const unreadable=await dm(collaborator.handle);
  await worker.fanout(unreadable.id,now,config);
  const extraDevice=await db.pushSubscription.findUniqueOrThrow({where:{endpointHash:pushDigest(unusable.endpoint)}});
  const extraJob=(await jobs(unreadable.id)).find(job=>job.subscriptionId===extraDevice.id)!;
  const priorRoot=process.env.INTEGRATION_ENCRYPTION_KEY!;
  const beforeBroken=calls.length;
  try{
    process.env.INTEGRATION_ENCRYPTION_KEY=randomBytes(32).toString('hex');
    assert.equal((await status(extra.cookie)).device.active,false);
    assert.equal((await status(extra.cookie)).device.subscriptionFingerprint,null);
    assert.equal((await (await request('/hub/notifications/unread-count','GET',undefined,extra.cookie)).json()).badgeEnabled,false);
    assert.equal(await worker.deliver(extraJob.id,now,config),'failed');
  }finally{process.env.INTEGRATION_ENCRYPTION_KEY=priorRoot;}
  assert.equal(calls.length,beforeBroken);
  assert.equal((await status(extra.cookie)).device,null,'An unreadable ciphertext must not keep claiming enabled status');
  await request('/hub/notifications/'+unreadable.id,'PATCH',{accountId:collaborator.id},collaborator.cookie);
  for(const job of await jobs(unreadable.id))if(job.status==='queued')assert.equal(await worker.deliver(job.id,now,config),'skipped');

  const final=await dm();
  await worker.fanout(final.id,now,config);
  const beforeLogout=calls.length;
  assert.equal((await request('/auth/logout','POST',undefined,owner.cookie)).status,204);
  assert.equal((await jobs(final.id)).length,0);
  assert.equal(calls.length,beforeLogout);
  // The scheduled path itself must bound fanout, claim and delivery, not
  // merely the isolated helpers. No-device notices remain in the inbox.
  const noDevice=await dm(), live=await dm(collaborator.handle);
  respond=async()=>({status:201});
  const batch=await worker.runOnce(new Date(Date.now()+2000));
  assert.ok(batch);assert.equal(batch.queued,1);assert.equal(batch.accepted,1);assert.equal(batch.workerErrors,0);
  assert.equal((await jobs(noDevice.id)).length,0);
  assert.equal((await db.notification.findUniqueOrThrow({where:{id:noDevice.id}})).pushPending,false);
  const liveJob=(await jobs(live.id))[0];
  await db.notificationPushDelivery.update({where:{id:liveJob.id},data:{updatedAt:new Date(Date.now()-8*86400000)}});
  await worker.runOnce(new Date(Date.now()+3000));
  assert.equal((await jobs(live.id)).length,0,'Terminal delivery metadata is retained for only seven days');
  assert.ok(await db.notification.findUnique({where:{id:live.id}}),'Cleanup does not delete the authoritative inbox entry');
  const expiring=await db.pushSubscription.findUniqueOrThrow({where:{endpointHash:pushDigest(sub3.endpoint)}});
  await db.session.update({where:{tokenHash:expiring.sessionTokenHash},data:{expiresAt:new Date(Date.now()-1)}});
  const expired=await dm(collaborator.handle);
  const beforeExpired=calls.length;
  await worker.runOnce(new Date(Date.now()+4000));
  assert.equal(await db.pushSubscription.count({where:{id:expiring.id}}),0);
  assert.equal((await jobs(expired.id)).length,0);assert.equal(calls.length,beforeExpired);
  // Distinct event channels still work even with the delivery feature off.
  process.env.WEB_PUSH_ENABLED='false';
  const off=await dm();
  assert.equal(off.pushPending,false);
  assert.equal(await worker.runOnce(),null);
});

test('all lock-screen notification categories have bounded generic translations',()=>{
  const kinds:NotificationKind[]=['post_published','project_feedback','discussion_reply','maker_followed','direct_message'];
  const locales:NotificationLocale[]=['en','fa','ru'];
  for(const kind of kinds){
    const payloads=locales.map(locale=>formatPushPayload(locale,kind,'fixture-id'));
    assert.equal(new Set(payloads.map(payload=>payload.title)).size,3);
    assert.equal(new Set(payloads.map(payload=>payload.body)).size,3);
    for(const payload of payloads){
      assert.equal(payload.href,'/'+payload.locale+'/notifications#notification-fixture-id');
      assert.equal(payload.tag,'vhouse-notice-fixture-id');
      assert.ok(Buffer.byteLength(JSON.stringify(payload))<2048);
    }
  }
});
