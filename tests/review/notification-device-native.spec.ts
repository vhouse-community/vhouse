import { chromium, expect, test, type BrowserContext, type Page } from "@playwright/test";
import { mkdtemp,rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loginFixture } from "./auth";

test.skip(({browserName})=>browserName!=="chromium","Native DevTools test is Chromium-only");
// The standalone headless shell lacks the full browser's notification
// platform. Review CI installs full Chromium, and this file uses it.
async function login(page:Page){
  await loginFixture(page.request,"notification-device-owner@example.test");
}
async function registerWorker(page:Page){
  await page.evaluate(async()=>{
    await navigator.serviceWorker.register("/sw.js",{scope:"/",updateViaCache:"none"});
    await navigator.serviceWorker.ready;
  });
}
test('real Chromium service worker displays localized synthetic DevTools push and rejects external destinations',async({baseURL})=>{
  // Use a disposable persistent profile: private browsing contexts can have
  // different native push/notification support even in full Chromium.
  const directory=await mkdtemp(join(tmpdir(),'vhouse-native-push-'));
  let context:BrowserContext|undefined;
  try {
    context=await chromium.launchPersistentContext(directory,{channel:'chromium',headless:true,baseURL,
      ...(process.env.VHOUSE_NOTIFICATION_NATIVE_CHROME?{executablePath:process.env.VHOUSE_NOTIFICATION_NATIVE_CHROME,args:['--no-sandbox']}:{}),
    });
    const page=context.pages()[0]??await context.newPage();
  await context.grantPermissions(['notifications'],{origin:new URL(baseURL!).origin});
  await login(page);
  await page.goto('/en/notifications');
  await registerWorker(page);
  const nativeProbe=await page.evaluate(async()=>{
    const registration=await navigator.serviceWorker.ready;
    await registration.showNotification('Synthetic browser capability probe',{tag:'vhouse-native-probe'});
    const notices=await registration.getNotifications({tag:'vhouse-native-probe'});
    for(const notice of notices)notice.close();
    return notices.length;
  });
  expect(nativeProbe,'Full Chromium must expose the native persistent notification API').toBe(1);
  const client=await context.newCDPSession(page);
  const origin=new URL(baseURL!).origin;
  const registrationId=await new Promise<string>((resolve,reject)=>{
    const timeout=setTimeout(()=>reject(new Error('Service worker registration not reported by DevTools')),10000);
    client.on('ServiceWorker.workerRegistrationUpdated',event=>{
      const registration=event.registrations.find((item:{scopeURL:string;isDeleted:boolean})=>item.scopeURL===origin+'/'&&!item.isDeleted);
      if(registration){clearTimeout(timeout);resolve(registration.registrationId);}
    });
    void client.send('ServiceWorker.enable').catch(reject);
  });
  const tag='vhouse-notice-cdp-fixture';
  const payload={v:1,title:'Новый ответ',body:'Откройте V-House, чтобы посмотреть новое уведомление.',locale:'ru',
    href:'/ru/notifications#notification-cdp-fixture',tag};
  const deliver=(data:object)=>client.send('ServiceWorker.deliverPushMessage',{origin,registrationId,data:JSON.stringify(data)});
  const notices=()=>page.evaluate(async()=>Array.from(await (await navigator.serviceWorker.ready).getNotifications(),notice=>({
    title:notice.title,body:notice.body,dir:notice.dir,lang:notice.lang,tag:notice.tag,data:notice.data,
  })));
  await deliver(payload);
  await expect.poll(async()=>(await notices()).find(notice=>notice.tag===tag)).toMatchObject({
    title:payload.title,body:payload.body,dir:'ltr',lang:'ru',data:{href:payload.href},
  });
  await deliver(payload);
  await expect.poll(async()=>(await notices()).filter(notice=>notice.tag===tag).length).toBe(1);
  await deliver({...payload,title:'UNTRUSTED_TITLE',href:'https://evil.example.test/redirect'});
  await expect.poll(async()=>(await notices()).find(notice=>notice.tag==='vhouse-notice-generic')).toMatchObject({
    title:'Новое уведомление V-House',data:{href:'/ru/notifications'},
  });
  await page.evaluate(async()=>{for(const notice of await (await navigator.serviceWorker.ready).getNotifications())notice.close();});
  await client.detach();
  }finally{await context?.close();await rm(directory,{recursive:true,force:true});}
});
