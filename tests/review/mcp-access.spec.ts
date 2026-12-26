import {expect,test} from '@playwright/test';

const login=async(page:import('@playwright/test').Page,email:string)=>{
  await expect(await page.request.post('/api/auth/login',{data:{email,password:'VHouse-demo-2026'}})).toBeOK();
};

test('credential page is a fresh tracker-free document; explicit reveal, denial and revocation',async({page})=>{
  await login(page,'review-writer@example.test');
  await page.goto('/en/docs');
  await page.evaluate(()=>{(window as typeof window&{oldPageMarker?:string}).oldPageMarker='tracked-document';});
  const navigation=page.waitForResponse(r=>r.request().isNavigationRequest()&&r.url().includes('/mcp/access'));
  await page.getByRole('link',{name:'Manage MCP access',exact:true}).click();
  const document=await navigation;
  expect(document.headers()['content-security-policy']).toContain("default-src 'none'; script-src 'nonce-");
  expect(document.headers()['content-security-policy']).not.toContain('https://');
  expect(document.headers()['cache-control']).toContain('no-store');
  expect(document.headers()['cross-origin-opener-policy']).toBe('same-origin');
  expect(await page.evaluate(()=>('oldPageMarker' in window))).toBeFalsy();
  await expect(page.locator('script')).toHaveCount(1);
  await expect(page.locator('script')).toHaveAttribute('src','/mcp-access.js');
  await expect(page.getByRole('heading',{name:'MCP access',exact:true})).toBeVisible();
  await expect(page.locator('#account')).toContainText('@review-writer');
  await expect(page.getByRole('checkbox',{name:/Administrator access/})).toHaveCount(0);
  await expect(page.getByRole('checkbox',{name:/Deployment access/})).not.toBeChecked();
  await expect(page.getByRole('checkbox',{name:/Private inbox access/})).not.toBeChecked();
  const name='Access review '+Date.now();
  await page.getByLabel('API key name').fill(name);
  const receipt=page.waitForResponse(r=>r.url().endsWith('/api/agent/api-keys/browser')&&r.request().method()==='POST');
  await page.getByRole('button',{name:'Create API key',exact:true}).click();
  const response=await receipt;
  expect(response.status()).toBe(201);
  const key=await response.json();
  expect(key.scopes).toEqual(['vhouse:manage']);
  await expect(page.getByText('Your API key is shown once')).toBeVisible();
  const field=page.locator('#one-time-mcp-key');
  await expect(field).toBeHidden();
  expect((await field.inputValue())==='').toBeTruthy();
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw new Error('denied');}}}));
  await page.getByRole('button',{name:'Copy key'}).click();
  await expect(page.getByText('Copy is unavailable. Select and copy the key manually.')).toBeVisible();
  await expect(field).toBeHidden();
  expect((await field.inputValue())==='').toBeTruthy();
  await page.evaluate(()=>Reflect.deleteProperty(navigator,'clipboard'));
  await page.context().grantPermissions(['clipboard-read','clipboard-write']);
  await page.getByRole('button',{name:'Copy key'}).click();
  await expect(page.getByText('Key copied.')).toBeVisible();
  expect(await page.evaluate(async token=>(await navigator.clipboard.readText())===token,key.token)).toBeTruthy();
  await page.evaluate(()=>navigator.clipboard.writeText(''));
  await expect(field).toBeHidden();
  await page.getByRole('button',{name:'Reveal key'}).click();
  await expect(field).toBeVisible();
  expect(await field.inputValue()===key.token).toBeTruthy();
  expect(page.url().includes(key.token)).toBeFalsy();
  expect(await page.evaluate(secret=>JSON.stringify(localStorage).includes(secret)||JSON.stringify(sessionStorage).includes(secret),key.token)).toBeFalsy();
  await page.getByRole('button',{name:'Hide key'}).click();
  expect((await field.inputValue())==='').toBeTruthy();
  await page.getByRole('button',{name:'I saved the key — close'}).click();
  await expect(field).toBeHidden();
  const row=page.locator('#keys>li').filter({has:page.getByText(name,{exact:true})});
  await expect(row).toBeVisible();
  page.once('dialog',dialog=>dialog.dismiss());
  await row.getByRole('button',{name:'Revoke API key'}).click();
  await expect(row.getByRole('button',{name:'Revoke API key'})).toBeVisible();
  page.once('dialog',dialog=>dialog.accept());
  await row.getByRole('button',{name:'Revoke API key'}).click();
  await expect(row.getByRole('button',{name:'Revoke API key'})).toHaveCount(0);
  await page.goto('/fa/mcp/access');
  await expect(page.getByRole('heading',{name:'دسترسی MCP',exact:true})).toBeVisible();
  await page.goto('/ru/mcp/access');
  await expect(page.getByRole('heading',{name:'Доступ к MCP',exact:true})).toBeVisible();
});

test('stale form and an open receipt cannot be used across account switches',async({page})=>{
  await login(page,'review-writer@example.test');
  await page.goto('/en/mcp/access');
  await expect(page.locator('#account')).toContainText('@review-writer');
  const staleName='Stale account fixture '+Date.now();
  await page.getByLabel('API key name').fill(staleName);
  // Another tab changes the shared cookie, without updating this form.
  await login(page,'review-reader@example.test');
  const attempted=page.waitForResponse(r=>r.url().endsWith('/api/agent/api-keys/browser')&&r.request().method()==='POST');
  await page.getByRole('button',{name:'Create API key',exact:true}).click();
  expect((await attempted).status()).toBe(409);
  await expect(page.locator('#account')).toContainText('@review-reader');
  const keys=await (await page.request.get('/api/agent/api-keys')).json();
  expect(keys.some((k:{name:string})=>k.name===staleName)).toBeFalsy();
  await page.getByLabel('API key name').fill('Receipt fixture '+Date.now());
  await page.getByRole('button',{name:'Create API key',exact:true}).click();
  await expect(page.getByText('Your API key is shown once')).toBeVisible();
  await page.getByRole('button',{name:'Reveal key'}).click();
  await expect(page.locator('#one-time-mcp-key')).toBeVisible();
  await login(page,'review-writer@example.test');
  await expect(page.locator('#receipt')).toBeHidden({timeout:12000});
  expect((await page.locator('#one-time-mcp-key').inputValue())==='').toBeTruthy();
  await expect(page.locator('#account')).toContainText('@review-writer');
});

test('eligible administrator must explicitly select administration',async({page})=>{
  await login(page,'maker@vhouse.local');
  await page.goto('/en/mcp/access');
  await expect(page.locator('#account')).toContainText('@ali-rezaei');
  const option=page.getByRole('checkbox',{name:/Administrator access/});
  await expect(option).toBeVisible();await expect(option).not.toBeChecked();
  await expect(page.getByRole('checkbox',{name:/Deployment access/})).not.toBeChecked();
  await expect(page.getByRole('checkbox',{name:/Private inbox access/})).not.toBeChecked();
  await option.check();
  const name='Administrator fixture '+Date.now();
  await page.getByLabel('API key name').fill(name);
  const receipt=page.waitForResponse(r=>r.url().endsWith('/api/agent/api-keys/browser')&&r.request().method()==='POST');
  await page.getByRole('button',{name:'Create API key',exact:true}).click();
  const response=await receipt;expect(response.status()).toBe(201);
  const key=await response.json();expect(key.scopes).toEqual(['vhouse:manage','vhouse:admin']);
  await expect(page.getByText('Your API key is shown once')).toBeVisible();
  await page.getByRole('button',{name:'I saved the key — close'}).click();
  await expect(option).not.toBeChecked();
  const row=page.locator('#keys>li').filter({has:page.getByText(name,{exact:true})});
  page.once('dialog',dialog=>dialog.accept());
  await row.getByRole('button',{name:'Revoke API key'}).click();
  await expect(row.getByRole('button',{name:'Revoke API key'})).toHaveCount(0);
});

test('receipt is not created when document becomes hidden during asynchronous account verification',async({page})=>{
  await login(page,'review-writer@example.test');
  await page.goto('/en/mcp/access');
  await expect(page.locator('#account')).toContainText('@review-writer');
  await expect(page.locator('#keys')).not.toBeEmpty();
  const name='Hidden receipt fixture '+Date.now();
  await page.getByLabel('API key name').fill(name);
  let reached!:()=>void, release!:()=>void;
  const intercepted=new Promise<void>(resolve=>{reached=resolve;});
  const paused=new Promise<void>(resolve=>{release=resolve;});
  await page.route('**/api/agent/access/account',async route=>{reached();await paused;await route.continue();},{times:1});
  await page.getByRole('button',{name:'Create API key',exact:true}).click();
  try{
    await intercepted;
    // Real Chromium with deterministic visibility timing while the actual network
    // account check is suspended. No secret existed when the hide event fired.
    await page.evaluate(()=>{
      Object.defineProperty(document,'visibilityState',{configurable:true,get:()=> 'hidden'});
      document.dispatchEvent(new Event('visibilitychange'));
    });
  }finally{release();}
  await expect(page.getByText('The key receipt was cleared to protect your credentials. Revoke the unused key if you did not save it.')).toBeVisible();
  await expect(page.locator('#receipt')).toBeHidden();
  expect((await page.locator('#one-time-mcp-key').inputValue())==='').toBeTruthy();
  await page.evaluate(()=>{Reflect.deleteProperty(document,'visibilityState');document.dispatchEvent(new Event('visibilitychange'));});
  const row=page.locator('#keys>li').filter({has:page.getByText(name,{exact:true})});
  await expect(row).toBeVisible();
  page.once('dialog',dialog=>dialog.accept());
  await row.getByRole('button',{name:'Revoke API key'}).click();
  await expect(row.getByRole('button',{name:'Revoke API key'})).toHaveCount(0);
});
