import { expect, test, type Page } from '@playwright/test';
import { createECDH, randomBytes } from 'node:crypto';
import { loginFixture } from './auth';

const endpointPath='/api/hub/notification-push';
async function login(page:Page,handle='notification-device-owner'){
  await loginFixture(page.request,handle+'@example.test');
}
async function status(page:Page){
  const response=await page.request.get(endpointPath);
  expect(response.ok()).toBe(true);
  return response.json();
}
async function registerWorker(page:Page){
  await page.evaluate(async()=>{
    await navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'});
    await navigator.serviceWorker.ready;
  });
}

function fixtureSubscription(){
  const key=createECDH('prime256v1');key.generateKeys();
  return {endpoint:'https://fcm.googleapis.com/wp/browser-fixture-'+randomBytes(8).toString('hex'),expirationTime:null,
    keys:{p256dh:key.getPublicKey().toString('base64url'),auth:randomBytes(16).toString('base64url')}};
}

test('explicit localized push enrollment, denial, recovery, account switch and opt-out (browser subscription mocked)',async({page})=>{
  const fixture=fixtureSubscription();
  await page.addInitScript(subscription=>{
    const key='fixture-push-sub',permission='fixture-push-permission',calls='fixture-push-calls';
    Object.defineProperty(Notification,'permission',{configurable:true,get:()=>localStorage.getItem(permission)||'default'});
    // The shell's native badge platform is absent; record permission and
    // consent via the server, not a fake OS badge.
    Object.defineProperty(navigator,'setAppBadge',{configurable:true,value:async()=>undefined});
    Object.defineProperty(navigator,'clearAppBadge',{configurable:true,value:async()=>undefined});
    function current(){
      const value=localStorage.getItem(key);
      if(!value)return null;
      const data=JSON.parse(value);
      return {...data,toJSON:()=>data,unsubscribe:async()=>{localStorage.removeItem(key);return true;}};
    }
    PushManager.prototype.getSubscription=async()=>current() as PushSubscription|null;
    PushManager.prototype.subscribe=async()=>{
      localStorage.setItem(calls,String(Number(localStorage.getItem(calls)||0)+1));
      if(localStorage.getItem('fixture-deny')==='true'){
        localStorage.setItem(permission,'denied');
        throw new DOMException('Synthetic denial','NotAllowedError');
      }
      localStorage.setItem(permission,'granted');localStorage.setItem(key,JSON.stringify(subscription));
      return current() as PushSubscription;
    };
  },fixture);
  await login(page);
  await expect(await page.request.patch('/api/hub/notification-settings',{data:{locale:'en'}})).toBeOK();
  await page.goto('/fa/notifications');
  await registerWorker(page);
  const enable=page.getByRole('button',{name:'فعال‌سازی اعلان‌ها',exact:true});
  await expect(enable).toBeVisible();
  expect((await status(page)).device).toBeNull();
  expect(await page.evaluate(()=>Number(localStorage.getItem('fixture-push-calls')||0))).toBe(0);
  await enable.click();
  await expect.poll(async()=>(await status(page)).device?.active).toBe(true);
  await expect(page.getByText('اعلان‌ها برای این دستگاه و نشست فعلی فعال‌اند. تنظیمات دستگاه ممکن است بر دریافت آن‌ها تأثیر بگذارد.',{exact:true})).toBeVisible();
  expect((await status(page)).locale).toBe('en');
  await page.getByRole('checkbox',{name:'نوشته‌های جدید سازندگانی که دنبال می‌کنم را هم به من اطلاع بده (همهٔ دستگاه‌های فعال)',exact:true}).check();
  await expect.poll(async()=>(await status(page)).includePublications).toBe(true);
  await page.goto('/ru/notifications');
  await expect(page.getByRole('heading',{name:'Уведомления на устройстве'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Отключить уведомления на устройстве'})).toBeVisible();
  await page.setViewportSize({width:390,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  // A browser can reissue the same endpoint with new encryption keys when
  // the SW rotation callback is not delivered. A URL match alone is not
  // proof that native alerts will decrypt; require an explicit reconnect.
  await page.evaluate(keys=>{
    const current=JSON.parse(localStorage.getItem('fixture-push-sub')!);
    localStorage.setItem('fixture-push-sub',JSON.stringify({...current,keys}));
  },fixtureSubscription().keys);
  await page.reload();
  await expect(page.getByRole('button',{name:'Переподключить уведомления',exact:true})).toBeVisible();
  expect((await status(page)).device.active).toBe(true); // server has the old, still-valid encrypted state
  await expect(page.getByText('Уведомления включены для этого устройства и текущего сеанса. Настройки системы могут влиять на доставку.',{exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'Переподключить уведомления',exact:true}).click();
  await page.getByRole('button',{name:'Включить уведомления',exact:true}).click();
  await expect.poll(async()=>(await status(page)).device?.active).toBe(true);

  // System-level revocation is observed without silently enrolling again.
  await page.evaluate(()=>localStorage.setItem('fixture-push-permission','denied'));
  await page.reload();
  await expect.poll(async()=>(await status(page)).device).toBeNull();
  await expect(page.getByText('Уведомления заблокированы в настройках браузера или системы.',{exact:true}).first()).toBeVisible();
  await page.evaluate(()=>localStorage.setItem('fixture-push-permission','granted'));
  await page.reload();
  await page.getByRole('button',{name:'Переподключить уведомления',exact:true}).click();
  await page.getByRole('button',{name:'Включить уведомления',exact:true}).click();
  await expect.poll(async()=>(await status(page)).device?.active).toBe(true);
  await page.getByRole('button',{name:'Отключить уведомления на устройстве'}).click();
  await expect.poll(async()=>(await status(page)).device).toBeNull();
  await expect.poll(async()=>page.evaluate(()=>localStorage.getItem('fixture-push-sub'))).toBeNull();

  // Native permission denial has no server enrolment and no auto retry.
  await page.evaluate(()=>{localStorage.setItem('fixture-deny','true');localStorage.setItem('fixture-push-permission','default');});
  await page.reload();
  await page.getByRole('button',{name:'Включить уведомления',exact:true}).click();
  await expect(page.getByText('Уведомления заблокированы в настройках браузера или системы.',{exact:true}).first()).toBeVisible();
  expect((await status(page)).device).toBeNull();
  await expect(page.getByRole('button',{name:'Включить уведомления',exact:true})).toHaveCount(0);

  // Permission is available again, but a lost save response must not look
  // enabled. The next explicit reconnect recovers the stale local endpoint.
  await page.evaluate(()=>{localStorage.removeItem('fixture-deny');localStorage.setItem('fixture-push-permission','default');});
  await page.reload();
  await page.route('**/api/hub/notification-push/subscription',route=>route.request().method()==='PUT'?route.abort():route.continue());
  await page.getByRole('button',{name:'Включить уведомления',exact:true}).click();
  await expect(page.getByRole('button',{name:'Переподключить уведомления',exact:true})).toBeVisible();
  expect((await status(page)).device).toBeNull();
  await page.unroute('**/api/hub/notification-push/subscription');
  await page.getByRole('button',{name:'Переподключить уведомления',exact:true}).click();
  await page.getByRole('button',{name:'Включить уведомления',exact:true}).click();
  await expect.poll(async()=>(await status(page)).device?.active).toBe(true);
  const old=await status(page);

  // Switching accounts replaces the old session. Browser permission remains
  // local but cannot silently transfer the old endpoint or permission sheet.
  await login(page,'notification-device-peer');
  // Resume the old tab with the new session. The service worker's explicit
  // session broadcast path is exercised in the offline handler tests.
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
  await expect(page.getByRole('button',{name:'Переподключить уведомления',exact:true})).toBeVisible();
  expect((await status(page)).device).toBeNull();
  const stale=await page.request.put(endpointPath+'/subscription',{data:{binding:old.binding,publicKey:old.publicKey,subscription:fixture,locale:'en'}});
  expect(stale.status()).toBe(409);
  await page.getByRole('button',{name:'Переподключить уведомления',exact:true}).click();
  await page.getByRole('button',{name:'Включить уведомления',exact:true}).click();
  await expect.poll(async()=>(await status(page)).device?.active).toBe(true);
  expect((await status(page)).locale).toBe('ru');
  await page.getByRole('button',{name:'Отключить уведомления на устройстве'}).click();
  await expect.poll(async()=>(await status(page)).device).toBeNull();
});

test('iPhone browser-tab simulation explains the Home Screen requirement without a permission prompt',async({browser,baseURL})=>{
  const context=await browser.newContext({baseURL,userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1',viewport:{width:390,height:844},hasTouch:true});
  const page=await context.newPage();
  try{
    await login(page,'notification-device-peer');
    await page.goto('/en/notifications');
    await expect(page.getByText('On iPhone or iPad, add V-House to your Home Screen (iOS 16.4 or later), then open it as a web app and enable notifications here.',{exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'Enable notifications',exact:true})).toHaveCount(0);
    expect((await status(page)).device).toBeNull();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  }finally{await context.close();}
});

test('registered Chromium worker processes synthetic events in its real runtime (display intercepted)',async({context,page,browserName})=>{
  test.skip(browserName!=='chromium','Playwright service worker evaluation is Chromium-only');
  await login(page);
  await page.goto('/en/notifications');
  await registerWorker(page);
  await page.reload();
  await page.waitForFunction(()=>navigator.serviceWorker.controller?.state==='activated');
  let result:unknown;
  await expect.poll(async()=>{
    const worker=context.serviceWorkers().find(candidate=>candidate.url().endsWith('/sw.js'));
    if(!worker)return false;
    try{result=await worker.evaluate(async()=>{
    // The shell's native OS notification platform is absent. Intercept only
    // the display call in this synthetic worker event; all production handler
    // logic, actual registration, runtime and account-scoped fetches run.
    const scope=globalThis as any;
    const collected:any[]=[];
    const original=scope.registration.showNotification;
    // These optional native OS calls are not provided by headless shell.
    Object.defineProperty(scope.navigator,'setAppBadge',{configurable:true,value:async()=>undefined});
    Object.defineProperty(scope.navigator,'clearAppBadge',{configurable:true,value:async()=>undefined});
    Object.defineProperty(scope.registration,'showNotification',{configurable:true,value:async(title:string,options:unknown)=>{
      collected.push({title,options});
    }});
    try{
      const run=async(payload:object)=>{
        const pending:Promise<unknown>[]=[];
        const event=new scope.PushEvent('push',{data:JSON.stringify(payload)});
        Object.defineProperty(event,'waitUntil',{value:(promise:Promise<unknown>)=>pending.push(promise)});
        scope.dispatchEvent(event);
        if(!pending.length)throw new Error('Production push handler did not register waitUntil');
        await Promise.all(pending);
      };
      await run({v:1,title:'پاسخ جدید',body:'برای دیدن اعلان جدید، V-House را باز کنید.',locale:'fa',
        href:'/fa/notifications#notification-fixture-worker',tag:'vhouse-notice-fixture-worker'});
      await run({v:1,title:'Unsafe',body:'Unsafe',locale:'en',href:'https://evil.example.test'});
      return collected;
    }finally{Object.defineProperty(scope.registration,'showNotification',{configurable:true,value:original});}
    });return true;}catch(error){
      if(error instanceof Error&&/Service worker restarted|Execution context was destroyed/.test(error.message))return false;
      throw error;
    }
  }).toBe(true);
  expect(result).toMatchObject([
    {title:'پاسخ جدید',options:{lang:'fa',dir:'rtl',tag:'vhouse-notice-fixture-worker',data:{href:'/fa/notifications#notification-fixture-worker'}}},
    {title:'New V-House notification',options:{data:{href:'/en/notifications'}}},
  ]);
});
