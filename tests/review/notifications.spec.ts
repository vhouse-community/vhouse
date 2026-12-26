import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';

test('notification language is explicit and shared between devices, with safe read actions', async ({ browser, page, baseURL }) => {
  const peer = await browser.newPage({baseURL});
  try {
    await expect(await page.request.post('/api/auth/login',{data:{email:'review-writer@example.test',password:'VHouse-demo-2026'}})).toBeOK();
    await expect(await peer.request.post('/api/auth/login',{data:{email:'review-reader@example.test',password:'VHouse-demo-2026'}})).toBeOK();
    await expect(await page.request.patch('/api/hub/notification-settings',{data:{locale:'en'}})).toBeOK();
    const title='Notification fixture '+randomUUID().slice(0,8);
    const post=await page.request.post('/api/posts',{data:{kind:'discussion',title,body:'A fictional notification fixture for browser review.'}});
    await expect(post).toBeOK();
    const id=(await post.json()).id;
    await expect(await peer.request.post('/api/posts/'+id+'/replies',{data:{body:'An isolated synthetic reply.'}})).toBeOK();
    await page.goto('/en/notifications');
    await expect(page.getByRole('heading',{name:'Notification language'})).toBeVisible();
    await expect(page.getByText('review-reader replied to your discussion',{exact:true}).first()).toBeVisible();
    const own=(await (await page.request.get('/api/hub/notifications')).json()).find((n:{href:string})=>n.href==='/community/posts/'+id+'#replies');
    expect(own.read).toBe(false);
    const initialUnread=(await (await page.request.get('/api/hub/notifications/unread-count')).json()).unreadCount;
    await expect(page.locator('[data-unread-count]:visible').first()).toHaveAttribute('data-unread-count',String(initialUnread));
    await page.setViewportSize({width:390,height:844});
    await expect(page.getByRole('button',{name:'Open menu',exact:true}).locator('[data-unread-count]').first()).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await page.setViewportSize({width:1280,height:720});

    const initialNotice = page.locator('article').filter({has:page.locator('a[href="/en/community/posts/'+id+'#replies"]')});
    await expect(initialNotice.locator('[lang="en"]')).toHaveAttribute('dir','ltr');
    await initialNotice.getByRole('link').click();
    await expect(page).toHaveURL(new RegExp('/en/community/posts/'+id+'#replies$'));
    expect((await (await page.request.get('/api/hub/notifications')).json()).find((n:{id:string})=>n.id===own.id).read).toBe(false);
    await page.goto('/en/notifications');
    // Explicit global language switch updates the account, while merely opening another locale does not.
    await page.getByRole('button',{name:'Language',exact:true}).first().click();
    await page.getByRole('menuitemradio',{name:'Русский'}).click();
    await expect(page).toHaveURL(/\/ru\/notifications$/);
    await expect(page.getByText('Новый ответ в вашем обсуждении от review-reader',{exact:true}).first()).toBeVisible();
    await expect(page.locator('article').filter({has:page.locator('a[href="/ru/community/posts/'+id+'#replies"]')}).locator('[lang="ru"]')).toHaveAttribute('dir','ltr');
    expect(await (await page.request.get('/api/hub/notification-settings')).json()).toEqual({locale:'ru'});
    await page.goto('/fa/notifications');
    await expect(page.locator('html')).toHaveAttribute('dir','rtl');
    await expect(page.getByText('Новый ответ в вашем обсуждении от review-reader',{exact:true}).first()).toBeVisible();
    await expect(page.getByRole('heading',{name:'زبان اعلان‌ها'})).toBeVisible();
    await page.getByRole('combobox',{name:'زبان اعلان‌ها'}).click();
    await page.getByRole('option',{name:'فارسی',exact:true}).click();
    await page.getByRole('button',{name:'ذخیره',exact:true}).click();
    await expect(page.getByText('review-reader به گفت‌وگوی شما پاسخ داد.',{exact:true}).first()).toBeVisible();
    const notice=page.locator('article').filter({has:page.locator('a[href="/community/posts/'+id+'#replies"]')});
    await expect(notice).toBeVisible();
    await expect(notice.locator('[lang="fa"]')).toHaveAttribute('dir','rtl');
    await notice.getByRole('button',{name:'علامت‌گذاری به‌عنوان خوانده‌شده',exact:true}).click();
    await expect(notice.getByRole('button',{name:'علامت‌گذاری به‌عنوان خوانده‌شده',exact:true})).toHaveCount(0);
    expect((await (await page.request.get('/api/hub/notifications')).json()).find((n:{id:string})=>n.id===own.id).read).toBe(true);
    const afterUnread=(await (await page.request.get('/api/hub/notifications/unread-count')).json()).unreadCount;
    if(afterUnread) await expect(page.locator('[data-unread-count]:visible').first()).toHaveAttribute('data-unread-count',String(afterUnread));
    else await expect(page.locator('[data-unread-count]:visible')).toHaveCount(0);

    expect((await (await peer.request.get('/api/hub/notifications')).json()).some((n:{id:string})=>n.id===own.id)).toBe(false);
    const peerLocale = await (await peer.request.get('/api/hub/notification-settings')).json();
    // Simulate a same-browser account switch in another tab, then focus the old tab.
    await expect(await page.request.post('/api/auth/login',{data:{email:'review-reader@example.test',password:'VHouse-demo-2026'}})).toBeOK();
    expect((await page.request.patch('/api/hub/notifications/all',{data:{accountId:own.userId}})).status()).toBe(409);
    await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
    await expect(notice).toHaveCount(0);
    expect(await (await page.request.get('/api/hub/notification-settings')).json()).toEqual(peerLocale);
  } finally {
    await page.request.post('/api/auth/login',{data:{email:'review-writer@example.test',password:'VHouse-demo-2026'}});
    await page.request.patch('/api/hub/notification-settings',{data:{locale:'en'}});
    await peer.close();
  }
});


test('older notifications load without duplicates and read controls preserve the loaded page', async ({page})=>{
  await expect(await page.request.post('/api/auth/login',{data:{email:'notification-reviewer@example.test',password:'VHouse-demo-2026'}})).toBeOK();
  await page.goto('/en/notifications');
  const rows=page.locator('main article[id^="notification-"]');
  await expect(rows).toHaveCount(25);
  await page.getByRole('button',{name:'Load older notifications'}).click();
  await expect(rows).toHaveCount(31);
  await expect(page.getByRole('button',{name:'Load older notifications'})).toHaveCount(0);
  const ids=await rows.evaluateAll(elements=>elements.map(element=>element.id));
  expect(new Set(ids).size).toBe(31);
  const oldest=rows.last();
  // Hold a real mark-one request: every other read control must wait rather
  // than letting out-of-order count responses replace newer state.
  let release:()=>void=()=>undefined;
  const hold=new Promise<void>(resolve=>{release=resolve;});
  await page.route('**/api/hub/notifications/*',async route=>{
    if(route.request().method()==='PATCH')await hold;
    await route.continue();
  });
  try {
    await oldest.getByRole('button',{name:'Mark as read'}).click();
    await expect(rows.first().getByRole('button',{name:'Mark as read'})).toBeDisabled();
    await expect(page.getByRole('button',{name:'Mark all as read'})).toBeDisabled();
  } finally {release();}

  await expect(oldest.getByRole('button',{name:'Mark as read'})).toHaveCount(0);
  await expect(rows).toHaveCount(31);
  await expect(page.locator('main').getByText('Unread notifications: 30',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Refresh notifications'}).click();
  await expect(rows).toHaveCount(25);
  await expect(page.locator('main').getByText('Unread notifications: 30',{exact:true})).toBeVisible();
});
