import assert from 'node:assert/strict';
import { createHash, webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const code=readFileSync('apps/web/public/sw.js','utf8');

function fixture() {
  const origin='https://vhouse.test';
  type Client={id:string;url:string;postMessage:(data:unknown)=>void;navigate:(url:string)=>Promise<{focus:()=>Promise<void>}|null>};
  const clients:Client[]=[];
  const notifications:{title:string;options:Record<string,unknown>}[]=[], messages:unknown[]=[], opened:string[]=[], navigated:string[]=[], badges:number[]=[], removed:string[]=[];
  const requests:{url:string;options:RequestInit}[]=[];
  const handlers=new Map<string,(event:any)=>void>();
  let fetcher=async(url:string,options:RequestInit)=>Response.json({unreadCount:5,badgeEnabled:true});
  let focused=0;
  function client(id:string,url:string):Client {
    return {id,url,postMessage:data=>messages.push({id,data}),navigate:async path=>{navigated.push(path);return {focus:async()=>{focused++;}};}};
  }
  const self={
    location:{origin},crypto:webcrypto,navigator:{setAppBadge:async (count:number)=>{badges.push(count);},clearAppBadge:async()=>{badges.push(0);}},
    registration:{showNotification:async(title:string,options:Record<string,unknown>)=>{notifications.push({title,options});},
      navigationPreload:{enable:async()=>undefined}},
    clients:{matchAll:async()=>clients,openWindow:async(url:string)=>{opened.push(url);},claim:async()=>undefined},
    addEventListener:(type:string,handler:(event:any)=>void)=>handlers.set(type,handler),
  };
  runInNewContext(code,{self,URL,AbortController,setTimeout,clearTimeout,Response,console,TextEncoder,btoa,
    fetch:async(url:string,options:RequestInit)=>{requests.push({url,options});return fetcher(url,options);},
    caches:{keys:async()=>['vhouse-v1-static','vhouse-v2-static','unrelated-cache'],delete:async(name:string)=>{removed.push(name);return true;}},
  });
  async function event(type:string,data:Record<string,unknown>){
    let waiting:Promise<unknown>|undefined;
    handlers.get(type)!({...data,waitUntil:(promise:Promise<unknown>)=>{waiting=promise;}});
    assert.ok(waiting,'Service-worker asynchronous work must use waitUntil: '+type);
    return waiting;
  }
  return {origin,self,notifications,messages,opened,navigated,badges,removed,requests,clients,client,event,
    setFetch:(fn:typeof fetcher)=>{fetcher=fn;},focused:()=>focused};
}

test('service worker displays each push with stable collapse tags, generic fallback and current account badge',async()=>{
  const f=fixture();
  f.clients.push(f.client('same',f.origin+'/en/notifications'),f.client('foreign','https://other.test/notifications'));
  const payload={v:1,title:'پاسخ جدید',body:'برای دیدن اعلان جدید، V-House را باز کنید.',locale:'fa',
    href:'/fa/notifications#notification-fixture-id',tag:'vhouse-notice-fixture-id'};
  await f.event('push',{data:{json:()=>payload}});
  await f.event('push',{data:{json:()=>payload}});
  assert.equal(f.notifications.length,2);
  assert.equal(f.notifications[0].options.tag,f.notifications[1].options.tag);
  assert.equal(f.notifications[0].options.renotify,false);
  assert.equal(f.notifications[0].options.dir,'rtl');
  assert.equal(f.notifications[0].options.lang,'fa');
  assert.equal(f.badges.at(-1),5);
  assert.ok(f.messages.every((message:any)=>message.id==='same'&&message.data.type==='vhouse:notification-incoming'));
  assert.ok(f.requests.every(request=>request.url==='/api/hub/notifications/unread-count'&&request.options.credentials==='same-origin'));
  await f.event('push',{data:{json:()=>({...payload,title:'Untrusted title',href:'https://evil.example/foo'})}});
  assert.equal(f.notifications[2].title,'اعلان جدید V-House');
  assert.equal((f.notifications[2].options.data as {href:string}).href,'/fa/notifications');
  await f.event('push',{data:{json:()=>{throw new Error('invalid JSON');}}});
  assert.equal(f.notifications[3].title,'New V-House notification');
  await f.event('push',{data:{json:()=>({locale:{toString:'invalid'},title:'Unsafe',body:'Unsafe'})}});
  assert.equal(f.notifications[4].title,'New V-House notification','Even malformed locale objects produce a visible fallback');

  f.setFetch(async()=>Response.json({unreadCount:900,badgeEnabled:false}));
  await f.event('push',{data:{json:()=>payload}});
  assert.equal(f.badges.at(-1),0,'An unenrolled current account never receives the former account badge');
});

test('service worker clicks stay in the authenticated inbox and leave unrelated editing tabs alone',async()=>{
  const f=fixture(), closed:string[]=[];
  f.clients.push(f.client('editor',f.origin+'/en/submit'),f.client('foreign','https://other.test/en/notifications'));
  await f.event('notificationclick',{notification:{data:{href:'https://evil.example/collect'},close:()=>closed.push('bad')}});
  assert.deepEqual(f.opened,[f.origin+'/en/notifications']);
  assert.deepEqual(f.navigated,[]);
  f.clients.push(f.client('inbox',f.origin+'/notifications'));
  await f.event('notificationclick',{notification:{data:{href:'/ru/notifications#notification-fixture-id'},close:()=>closed.push('good')}});
  assert.deepEqual(f.navigated,[f.origin+'/ru/notifications#notification-fixture-id']);
  assert.equal(f.focused(),1);
  assert.deepEqual(closed,['bad','good']);
});

test('subscription rotation requests use only the same authenticated origin; logout invalidates an older badge fetch',async()=>{
  const f=fixture(), previousEndpoint='https://fcm.googleapis.com/wp/old-fixture';
  f.clients.push(f.client('source',f.origin+'/en/profile'),f.client('other-tab',f.origin+'/en/notifications'));
  const old={endpoint:previousEndpoint,keys:{p256dh:'old-synthetic-key',auth:'old-synthetic-auth'}};
  const previousFingerprint=createHash('sha256').update(previousEndpoint+'\n'+old.keys.p256dh+'\n'+old.keys.auth).digest('base64url');
  const oldSubscription={endpoint:previousEndpoint,toJSON:()=>old};
  const next={endpoint:'https://fcm.googleapis.com/wp/new-fixture',keys:{p256dh:'synthetic',auth:'synthetic'}};
  await f.event('pushsubscriptionchange',{oldSubscription,newSubscription:{toJSON:()=>next}});
  assert.equal(f.requests[0].url,'/api/hub/notification-push/subscription');
  assert.equal(f.requests[0].options.method,'PATCH');
  assert.equal(f.requests[0].options.redirect,'error');
  assert.deepEqual(JSON.parse(String(f.requests[0].options.body)),{previousEndpoint,previousFingerprint,subscription:next});
  await f.event('pushsubscriptionchange',{oldSubscription});
  const deleted=f.requests.find(request=>request.options.method==='DELETE')!;
  assert.deepEqual(JSON.parse(String(deleted.options.body)),{previousEndpoint,previousFingerprint});
  let resolveFetch:(response:Response)=>void=()=>undefined;
  const deferred=new Promise<Response>(resolve=>{resolveFetch=resolve;});
  f.setFetch(async()=>deferred);
  const pending=f.event('push',{data:undefined});
  await new Promise(resolve=>setTimeout(resolve,0));
  await f.event('message',{data:{type:'vhouse:session-changed'},source:{id:'source'}});
  resolveFetch(Response.json({unreadCount:99,badgeEnabled:true}));
  await pending;
  assert.equal(f.badges.at(-1),0,'An older authenticated badge response cannot overwrite account switch');
  assert.ok(f.messages.some((message:any)=>message.id==='other-tab'&&message.data.type==='vhouse:session-sync'));
  assert.ok(!f.messages.some((message:any)=>message.id==='source'&&message.data.type==='vhouse:session-sync'));
  await f.event('activate',{});
  assert.deepEqual(f.removed,['vhouse-v1-static'],'Worker updates never remove another application cache');
});
