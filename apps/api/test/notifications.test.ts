import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { createApp } from '../src/app';
import { startTestApp } from './test-app';
import { registerAccount, verificationMailbox } from './auth-helpers';
import { Database } from '../src/database';
import { formatNotification, safeNotificationHref, resolveNotificationLocale, type NotificationKind, type NotificationLocale } from '../src/notifications';

// Optional real PostgreSQL acceptance. The caller must have already migrated
// a fresh disposable local review database. The usual CI suite remains SQLite.
async function startNotificationTest(t: TestContext) {
  const postgres = process.env.VHOUSE_NOTIFICATION_TEST_POSTGRES;
  if (!postgres) return startTestApp(t);
  const url = new URL(postgres);
  if (url.protocol !== 'postgresql:' || url.hostname !== '127.0.0.1' ||
      !/^\/vhouse_review_[a-z0-9_]+$/.test(url.pathname) || url.search || url.hash) {
    throw new Error('Use a disposable loopback vhouse_review_* PostgreSQL database.');
  }
  process.env.DATABASE_URL = postgres;
  process.env.APP_ORIGIN = 'http://localhost:3000';
  process.env.NODE_ENV = 'test';
  const app = await createApp(false);
  t.after(() => app.close());
  await app.listen(0, '127.0.0.1');
  return { app, base: await app.getUrl() };
}

test('notification parity, stable event keys, privacy, and explicit account locale', { timeout: 90000 }, async t => {
  const { base, app } = await startNotificationTest(t);
  const db = app.get(Database);
  const mailbox = verificationMailbox(t);
  async function request(path: string, method = 'GET', body?: unknown, cookie = '') {
    return fetch(base + path, { method, headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: body === undefined ? undefined : JSON.stringify(body) });
  }
  async function register(handle: string) {
    return registerAccount(mailbox, (path, body) => request(path, 'POST', body), {
      email: handle + '@example.test', handle, name: handle, password: 'test-password-123'
    });
  }
  async function inbox(cookie: string) {
    const response = await request('/hub/notifications', 'GET', undefined, cookie);
    assert.equal(response.status, 200);
    return await response.json();
  }
  const maker = await register('notification-maker');
  const peer = await register('notification-peer');
  const stranger = await register('notification-stranger');
  const post = await request('/posts', 'POST', { kind: 'discussion', title: 'Fixture discussion', body: 'A public synthetic fixture for notifications.' }, maker);
  assert.equal(post.status, 201);
  const postId = (await post.json()).id;
  assert.equal((await request('/posts/' + postId + '/replies', 'POST', { body: 'Public reply' }, peer)).status, 201);
  assert.equal((await inbox(maker)).length, 1, 'REST reply must produce the same owner notification as the hub route');
  const root = await request('/hub/posts/' + postId + '/thread', 'POST', { body: 'Another public reply' }, peer);
  assert.equal(root.status, 201);
  const parentId = (await root.json()).id;
  assert.equal((await request('/hub/posts/' + postId + '/thread', 'POST', { body: 'A nested reply', parentId }, maker)).status, 201);
  assert.equal((await inbox(maker)).length, 2);
  assert.equal((await inbox(peer)).length, 1, 'Nested reply notifies the parent author');
  await request('/hub/posts/' + postId + '/thread', 'POST', { body: 'Self reply' }, maker);
  assert.equal((await inbox(maker)).length, 2);

  const simultaneous = await Promise.all(Array.from({length: 4}, () => request('/hub/makers/notification-maker/follow', 'PUT', { active: true }, peer)));
  assert.ok(simultaneous.every(response => response.status === 200));
  for (const active of [true, true, false, true]) {
    assert.equal((await request('/hub/makers/notification-maker/follow', 'PUT', { active }, peer)).status, 200);
  }
  assert.equal((await inbox(maker)).filter((row: { text: string }) => row.text.includes('followed')).length, 1, 'Repeated re-follow must not spam the same account');
  assert.equal((await request('/posts', 'POST', { kind: 'discussion', title: 'Another fixture', body: 'Notify an opted-in follower.' }, maker)).status, 201);
  assert.equal((await inbox(peer)).length, 2);
  assert.equal((await request('/hub/messages', 'POST', { handle: 'notification-maker', body: 'PRIVATE_FIXTURE_MESSAGE_BODY' }, peer)).status, 201);
  const beforeLocale = await inbox(maker);
  assert.equal(beforeLocale.length, 4);
  assert.ok(!JSON.stringify(beforeLocale).includes('PRIVATE_FIXTURE_MESSAGE_BODY'));
  assert.equal((await inbox(stranger)).length, 0);
  const fallback = await (await request('/hub/notifications?locale=ru', 'GET', undefined, maker)).json();
  assert.ok(fallback.every((row: { locale: string }) => row.locale === 'ru'));
  assert.deepEqual(await (await request('/hub/notification-settings','GET',undefined,maker)).json(), {locale:null}, 'A route locale must not become an account setting');
  assert.equal((await request('/hub/notifications')).status, 401);
  assert.equal((await request('/hub/notification-settings', 'PATCH', { locale: 'xx' }, maker)).status, 400);
  assert.equal((await request('/hub/notification-settings', 'PATCH', { locale: 'ru' })).status, 401);
  assert.equal((await request('/hub/notification-settings', 'PATCH', { locale: 'ru' }, maker)).status, 200);
  const ru = await inbox(maker);
  assert.ok(ru.every((row: { locale: string }) => row.locale === 'ru'));
  assert.ok(ru.some((row: { text: string }) => row.text.includes('Новое сообщение')));
  const otherLogin = await request('/auth/login', 'POST', {email:'notification-maker@example.test', password:'test-password-123'});
  assert.equal(otherLogin.status, 200);
  const secondDevice = otherLogin.headers.getSetCookie()[0].split(';')[0];
  assert.ok(secondDevice);
  assert.ok((await inbox(secondDevice)).every((row: {locale:string})=>row.locale==='ru'));
  assert.deepEqual(await (await request('/hub/notification-settings', 'GET', undefined, secondDevice)).json(), {locale:'ru'});
  const ignoredFallback = await (await request('/hub/notifications?locale=fa','GET',undefined,secondDevice)).json();
  assert.ok(ignoredFallback.every((row:{locale:string})=>row.locale==='ru'));
  assert.equal((await request('/hub/notification-settings', 'PATCH', { locale: 'fa' }, maker)).status, 200);
  const fa = await inbox(maker);
  assert.ok(fa.every((row: { locale: string }) => row.locale === 'fa'));
  const makerId = (await db.user.findUniqueOrThrow({ where: { handle: 'notification-maker' } })).id;
  const follow = await db.notification.findFirstOrThrow({where:{userId:makerId,kind:'maker_followed'}});
  const oldDate = new Date(Date.now()-25*60*60*1000);
  await db.notification.update({where:{id:follow.id},data:{createdAt:oldDate,eventKey:follow.eventKey!.replace(/[^:]+$/,oldDate.toISOString().slice(0,10))}});
  await request('/hub/makers/notification-maker/follow','PUT',{active:false},peer);
  await request('/hub/makers/notification-maker/follow','PUT',{active:true},peer);
  assert.equal(await db.notification.count({where:{userId:makerId,kind:'maker_followed'}}),2,'Legitimate refollow after a quiet day can notify');
  assert.equal((await request('/hub/notifications?accountId='+makerId,'GET',undefined,stranger)).status,409);
  assert.equal((await request('/hub/notification-settings','PATCH',{locale:'en',accountId:makerId},stranger)).status,409);
  assert.equal((await request('/hub/notifications/all','PATCH',{accountId:makerId},stranger)).status,409);
  assert.deepEqual(await (await request('/hub/notification-settings','GET',undefined,stranger)).json(),{locale:null});
  const legacy = await db.notification.create({ data: { userId: makerId, text: 'Legacy fixture', href: '/dashboard' } });
  assert.equal((await inbox(maker)).find((row: { id: string }) => row.id === legacy.id).text, 'Legacy fixture');
  assert.equal((await request('/hub/notifications/' + legacy.id, 'PATCH', {}, stranger)).status, 200);
  assert.equal((await db.notification.findUniqueOrThrow({ where: { id: legacy.id } })).read, false);
  assert.equal((await request('/hub/notifications/' + legacy.id, 'PATCH', {}, maker)).status, 200);
  assert.equal((await db.notification.findUniqueOrThrow({ where: { id: legacy.id } })).read, true);
  const badHref = await db.notification.create({data:{userId:makerId,text:'Unsafe legacy link',href:'//example.test'}});
  assert.equal((await inbox(maker)).find((row:{id:string})=>row.id===badHref.id).href,null);

  const peerId=(await db.user.findUniqueOrThrow({where:{handle:'notification-peer'}})).id;
  const coOwnerId=(await db.user.findUniqueOrThrow({where:{handle:'notification-stranger'}})).id;
  const ordinaryFollower=await db.user.create({data:{handle:'notice-follower',email:'notice-follower@example.test',name:'Fictional ordinary follower'}});
  const project=await db.project.create({data:{slug:'notification-project',name:'Fixture project',tagline:'Fictional fixture',description:'Project owner notification fixture',category:'dev',stage:'building',website:'',art:'code',tags:[],makerId,coOwners:{connect:{id:coOwnerId}}}});
  await db.follow.createMany({data:[makerId,coOwnerId,ordinaryFollower.id].map(followerId=>({followerId,followedId:peerId}))});
  const postAboutProject=await request('/posts','POST',{kind:'discussion',topic:'feedback',projectSlug:project.slug,title:'Public feedback',body:'A fictional outside member comment about a project.'},peer);
  assert.equal(postAboutProject.status,201);
  const feedbackId=(await postAboutProject.json()).id;
  const projectNotices=await db.notification.findMany({where:{eventKey:'post:'+feedbackId},select:{userId:true,kind:true,resourceTitle:true,href:true}});
  assert.equal(projectNotices.length,3);
  for(const ownerId of [makerId,coOwnerId]) {
    const notice=projectNotices.find(row=>row.userId===ownerId);
    assert.equal(notice?.kind,'project_feedback');assert.equal(notice?.resourceTitle,project.name);assert.equal(notice?.href,'/community/posts/'+feedbackId);
  }
  assert.equal(projectNotices.find(row=>row.userId===ordinaryFollower.id)?.kind,'post_published');
  assert.ok(!projectNotices.some(row=>row.userId===peerId));
  const previousFeedback=await db.notification.count({where:{kind:'project_feedback'}});
  const ownDiscussion=await request('/posts','POST',{kind:'discussion',projectSlug:project.slug,title:'Owner discussion',body:'A co-owner started a discussion about their own project.'},stranger);
  assert.equal(ownDiscussion.status,201);
  assert.equal(await db.notification.count({where:{kind:'project_feedback'}}),previousFeedback,'A co-owner post must not fan out project notices');
  assert.equal((await request('/posts','POST',{kind:'update',projectSlug:project.slug,title:'Unauthorized owner update',body:'An outside user may not publish a build update.'},peer)).status,403);
  assert.equal(await db.notification.count({where:{kind:'project_feedback'}}),previousFeedback);
  await db.project.update({where:{id:project.id},data:{coOwners:{disconnect:{id:coOwnerId}}}});
  const helpPost=await request('/posts','POST',{kind:'help',projectSlug:project.slug,title:'Project question',body:'A public fictional help request connected to the project.'},peer);
  assert.equal(helpPost.status,201);
  const helpId=(await helpPost.json()).id;
  const helpNotices=await db.notification.findMany({where:{eventKey:'post:'+helpId},select:{userId:true,kind:true}});
  assert.equal(helpNotices.find(row=>row.userId===makerId)?.kind,'project_feedback');
  assert.equal(helpNotices.find(row=>row.userId===coOwnerId)?.kind,'post_published','Former co-owner gets only the ordinary publication because they still follow the author');

  // A forced local insert failure must not leave a committed reply without an
  // event. This synthetic trigger never exists outside the disposable fixture.
  const postgres = Boolean(process.env.VHOUSE_NOTIFICATION_TEST_POSTGRES);
  if (postgres) {
    await db.$executeRawUnsafe(`CREATE FUNCTION notification_fixture_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fixture rollback'; END; $$`);
    await db.$executeRawUnsafe(`CREATE TRIGGER notification_fixture_failure BEFORE INSERT ON "Notification" FOR EACH ROW WHEN (NEW.kind IN ('discussion_reply','project_feedback')) EXECUTE FUNCTION notification_fixture_failure()`);
  } else await db.$executeRawUnsafe(`CREATE TRIGGER notification_fixture_failure BEFORE INSERT ON "Notification" WHEN NEW.kind IN ('discussion_reply','project_feedback') BEGIN SELECT RAISE(ABORT, 'fixture rollback'); END`);
  const originalReplies = await db.reply.count({where:{postId}});
  const originalProjectPosts = await db.post.count({where:{projectId:project.id}});
  const originalNotifications = await db.notification.count();
  try {
    assert.equal((await request('/posts/'+postId+'/replies','POST',{body:'Should roll back'},peer)).status,500);
    assert.equal(await db.reply.count({where:{postId}}),originalReplies);
    assert.equal((await request('/posts','POST',{kind:'discussion',projectSlug:project.slug,title:'Should roll back',body:'A fake project feedback for rollback testing.'},peer)).status,500);
    assert.equal(await db.post.count({where:{projectId:project.id}}),originalProjectPosts);
    assert.equal(await db.notification.count(),originalNotifications);
  } finally {
    await db.$executeRawUnsafe(postgres ? 'DROP TRIGGER notification_fixture_failure ON "Notification"' : 'DROP TRIGGER notification_fixture_failure');
    if (postgres) await db.$executeRawUnsafe('DROP FUNCTION notification_fixture_failure()');
  }
  const keys = await db.notification.findMany({where:{kind:{not:null}},select:{userId:true,eventKey:true}});
  assert.ok(keys.every(row=>row.eventKey));
  assert.equal(new Set(keys.map(row=>JSON.stringify([row.userId,row.eventKey]))).size,keys.length);

  // Exercise stable cursor ties, a new arrival between pages, and read count
  // ownership independently of the latest-100 compatibility route.
  const stamp=new Date(Date.now()+60000);
  await db.notification.createMany({data:Array.from({length:31},(_,i)=>({id:'page-fixture-'+String(i).padStart(2,'0'),userId:makerId,text:'Older fixture '+i,href:'/dashboard',createdAt:stamp}))});
  const firstPage=await (await request('/hub/notifications/page?limit=7','GET',undefined,maker)).json();
  assert.equal(firstPage.items.length,7);assert.ok(firstPage.nextCursor);
  // Cursors specify ordering, not authority: a foreign position must never
  // allow an account to enumerate another member's notices.
  const foreignPage=await (await request('/hub/notifications/page?limit=7&before='+encodeURIComponent(firstPage.nextCursor),'GET',undefined,stranger)).json();
  assert.ok(foreignPage.items.every((item:{userId:string})=>item.userId===coOwnerId));
  assert.ok(!foreignPage.items.some((item:{id:string})=>firstPage.items.some((row:{id:string})=>row.id===item.id)));
  const newArrival=await db.notification.create({data:{userId:makerId,text:'Arrived between pages',href:'/dashboard',createdAt:new Date(stamp.getTime()+60000)}});
  const traversed=new Set<string>();
  let current=firstPage;
  while(true){
    for(const item of current.items){assert.ok(!traversed.has(item.id),'No repeat across tied timestamp pages');assert.equal(item.userId,makerId);traversed.add(item.id);}
    if(!current.nextCursor)break;
    current=await (await request('/hub/notifications/page?limit=7&before='+encodeURIComponent(current.nextCursor),'GET',undefined,maker)).json();
  }
  assert.equal(traversed.size,await db.notification.count({where:{userId:makerId}})-1);
  assert.ok(!traversed.has(newArrival.id),'Newer activity belongs on refreshed first page');
  const refreshedPage=await (await request('/hub/notifications/page','GET',undefined,maker)).json();
  assert.equal(refreshedPage.items[0].id,newArrival.id);
  assert.equal((await request('/hub/notifications/page?before=!invalid','GET',undefined,maker)).status,400);
  assert.equal((await request('/hub/notifications/page?accountId='+makerId,'GET',undefined,stranger)).status,409);
  assert.equal((await request('/hub/notifications/unread-count?handle=notification-maker','GET',undefined,stranger)).status,409);
  assert.equal((await request('/hub/notifications/unread-count?accountId='+makerId,'GET',undefined,stranger)).status,409);
  const {unreadCount}=await (await request('/hub/notifications/unread-count','GET',undefined,maker)).json();
  assert.equal(unreadCount,refreshedPage.unreadCount);
  const oneRead=await (await request('/hub/notifications/'+newArrival.id,'PATCH',{accountId:makerId},maker)).json();
  assert.equal(oneRead.unreadCount,unreadCount-1);
  const otherUnread=await db.notification.count({where:{userId:coOwnerId,read:false}});
  const allRead=await (await request('/hub/notifications/all','PATCH',{accountId:makerId},maker)).json();
  assert.equal(allRead.unreadCount,0);
  assert.equal(await db.notification.count({where:{userId:coOwnerId,read:false}}),otherUnread);


});

test('every notification event has explicit localized content and safe local links', () => {
  const kinds: NotificationKind[] = ['post_published','project_feedback','discussion_reply','maker_followed','direct_message'];
  const locales: NotificationLocale[] = ['en','fa','ru'];
  for(const kind of kinds) {
    const row={kind,actorName:'آزمایش Maker',resourceTitle:'Fixture title',text:'Historical text',href:'/community/posts/abc#replies'};
    const rendered=locales.map(locale=>formatNotification(row,locale));
    assert.equal(new Set(rendered.map(item=>item.title)).size,3);
    assert.equal(new Set(rendered.map(item=>item.text)).size,3);
    for(const item of rendered) {
      assert.ok(item.text.includes(row.actorName));assert.equal(item.href,row.href);assert.equal(item.kind,kind);
      assert.equal(item.text.includes(row.resourceTitle),kind==='post_published'||kind==='project_feedback');
    }
  }
  for(const href of ['https://example.test','//example.test','/\\example.test','/a/../..//example.test','/%2f%2fexample.test','/example%5Ctest','/\n/evil','/%0aevil']) assert.equal(safeNotificationHref(href),null,href);
  assert.equal(safeNotificationHref('/builders/abc'),'/builders/abc');
  const legacy=formatNotification({kind:null,actorName:null,resourceTitle:null,text:'A preserved old notice',href:'/dashboard'},'fa');
  assert.deepEqual(legacy,{kind:null,title:null,text:'A preserved old notice',locale:null,href:'/dashboard'});
  assert.equal(resolveNotificationLocale(null,'ru'),'ru');
  assert.equal(resolveNotificationLocale('fa','ru'),'fa');
  assert.equal(resolveNotificationLocale('xx','xx'),'en');
});
