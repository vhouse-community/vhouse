import { test, expect, type Page } from '@playwright/test';
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const sharp = createRequire(resolve('apps/api/package.json'))('sharp') as typeof import('sharp');
const fixtureHandle='review-avatar';
const fixtureEmail=fixtureHandle+'@example.test';
type Fixture = { name: string; mimeType: string; buffer: Buffer; check?: (data:Buffer) => Promise<void> };

function bmp(width: number, height: number): Buffer {
  const row = Math.ceil(width * 3 / 4) * 4;
  const out = Buffer.alloc(54 + row * height);
  out.write('BM'); out.writeUInt32LE(out.length, 2); out.writeUInt32LE(54, 10);
  out.writeUInt32LE(40, 14); out.writeInt32LE(width, 18); out.writeInt32LE(height, 22);
  out.writeUInt16LE(1, 26); out.writeUInt16LE(24, 28); out.writeUInt32LE(row * height, 34);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const offset = 54 + y * row + x * 3; out.set([90, 140, 220], offset);
  }
  return out;
}

function ico(png: Buffer, side: number) {
  const prefix = Buffer.alloc(22);
  prefix.writeUInt16LE(1, 2); prefix.writeUInt16LE(1, 4);
  prefix[6] = prefix[7] = side; prefix.writeUInt16LE(1, 10); prefix.writeUInt16LE(32, 12);
  prefix.writeUInt32LE(png.length, 14); prefix.writeUInt32LE(22, 18);
  return Buffer.concat([prefix, png]);
}

async function color(data: Buffer, y: number) {
  const result = await sharp(data).extract({left:32,top:y,width:1,height:1}).removeAlpha().raw().toBuffer();
  return [...result];
}

async function fixtures(): Promise<Fixture[]> {
  const side = 64;
  const basic = sharp({create:{width:side,height:side,channels:3,background:'#E75422'}});
  const alpha = sharp({create:{width:side,height:side,channels:4,background:{r:100,g:40,b:200,alpha:.35}}});
  const input = Buffer.alloc(96*64*3);
  for(let y=0;y<64;y++) for(let x=0;x<96;x++) input.set(x<48?[240,0,0]:[0,0,240],(y*96+x)*3);
  const rotated = await sharp(input,{raw:{width:96,height:64,channels:3}}).withMetadata({orientation:6})
    .withExifMerge({IFD0:{Artist:'synthetic fixture metadata'}}).jpeg().toBuffer();
  const twoFrames=Buffer.concat([Buffer.from([240,0,0]).subarray(0,3), Buffer.from([0,0,240])]);
  const pixels=Buffer.alloc(64*64*3*2);
  for(let p=0;p<pixels.length;p+=3)pixels.set(p<64*64*3?twoFrames.subarray(0,3):twoFrames.subarray(3),p);
  const animated=await sharp(pixels,{raw:{width:64,height:128,channels:3,pageHeight:64}}).gif({delay:[70,70],loop:0}).toBuffer();
  expect((await sharp(animated).metadata()).pages).toBe(2);
  const animatedWebp=await sharp(pixels,{raw:{width:64,height:128,channels:3,pageHeight:64}}).webp({delay:[70,70],loop:0,lossless:true}).toBuffer();
  const pageTiff=await sharp(pixels,{raw:{width:64,height:128,channels:3,pageHeight:64}}).tiff({compression:'lzw'}).toBuffer();
  expect((await sharp(animatedWebp).metadata()).pages).toBe(2);
  expect((await sharp(pageTiff).metadata()).pages).toBe(2);
  const firstFrame=async(data:Buffer)=>{const p=await color(data,32);expect(p[0]).toBeGreaterThan(p[2]*3)};
  return [
    {name:'ordinary.jpg',mimeType:'image/jpeg',buffer:await basic.clone().jpeg().toBuffer()},
    {name:'PROGRESSIVE.JPG',mimeType:'image/jpeg',buffer:await basic.clone().jpeg({progressive:true}).toBuffer()},
    {name:'image.jfif',mimeType:'',buffer:await basic.clone().jpeg().toBuffer()},
    {name:'cmyk.jpeg',mimeType:'image/jpeg',buffer:await basic.clone().toColourspace('cmyk').jpeg().toBuffer()},
    {name:'oriented.jpeg',mimeType:'image/jpeg',buffer:rotated,check:async data=>{
      const top=await color(data,8),bottom=await color(data,55);
      expect(top[0]).toBeGreaterThan(top[2]*3);
      expect(bottom[2]).toBeGreaterThan(bottom[0]*3);
    }},
    {name:'gray.jpeg',mimeType:'image/jpeg',buffer:await basic.clone().greyscale().jpeg().toBuffer()},
    {name:'palette.png',mimeType:'image/png',buffer:await basic.clone().png({palette:true}).toBuffer()},
    {name:'gray16.png',mimeType:'image/png',buffer:readFileSync(resolve('tests/fixtures/avatar-16bit.png'))},
    {name:'animation.apng',mimeType:'image/apng',buffer:readFileSync(resolve('tests/fixtures/avatar-animation.apng')),check:firstFrame},
    {name:'transparent.PNG',mimeType:'image/png',buffer:await alpha.clone().png().toBuffer(),check:async data=>{expect((await sharp(data).metadata()).hasAlpha).toBe(true)}},
    {name:'wrong-mime.jpg',mimeType:'application/octet-stream',buffer:await basic.clone().png().toBuffer()},
    {name:'transparent.webp',mimeType:'image/webp',buffer:await alpha.clone().webp().toBuffer()},
    {name:'lossless.webp',mimeType:'image/webp',buffer:await alpha.clone().webp({lossless:true}).toBuffer(),check:async data=>{expect((await sharp(data).metadata()).hasAlpha).toBe(true)}},
    {name:'animated.gif',mimeType:'image/gif',buffer:animated,check:firstFrame},
    {name:'animated.webp',mimeType:'image/webp',buffer:animatedWebp,check:firstFrame},
    {name:'camera.avif',mimeType:'image/avif',buffer:await basic.clone().avif().toBuffer()},
    {name:'10bit.avif',mimeType:'image/avif',buffer:await basic.clone().avif({bitdepth:10}).toBuffer()},
    {name:'alpha.avif',mimeType:'image/avif',buffer:await alpha.clone().avif().toBuffer(),check:async data=>{expect((await sharp(data).metadata()).hasAlpha).toBe(true)}},
    {name:'bitmap.BMP',mimeType:'image/bmp',buffer:bmp(side,side)},
    {name:'icon.ico',mimeType:'image/x-icon',buffer:ico(await basic.clone().png().toBuffer(),side)},
    {name:'scan.tiff',mimeType:'image/tiff',buffer:await basic.clone().tiff().toBuffer()},
    {name:'lzw.tif',mimeType:'image/tiff',buffer:await basic.clone().tiff({compression:'lzw'}).toBuffer()},
    {name:'deflate.tiff',mimeType:'image/tiff',buffer:await basic.clone().tiff({compression:'deflate'}).toBuffer()},
    {name:'jpeg-compressed.tiff',mimeType:'image/tiff',buffer:await basic.clone().tiff({compression:'jpeg'}).toBuffer()},
    {name:'multipage.tiff',mimeType:'image/tiff',buffer:pageTiff,check:firstFrame},
    {name:'high-detail.jpg',mimeType:'image/jpeg',buffer:await sharp(randomBytes(448*448*3),{raw:{width:448,height:448,channels:3}}).jpeg({quality:92}).toBuffer()},
    {name:'camera.JPG',mimeType:'image/jpeg',buffer:await sharp(randomBytes(1800*2400*3),{raw:{width:1800,height:2400,channels:3}})
      .jpeg({quality:92}).toBuffer()},
    {name:'camera-48mp.jpg',mimeType:'image/jpeg',buffer:await sharp({create:{width:8000,height:6000,channels:3,background:'#607888'}}).jpeg().toBuffer()},
  ];
}

async function login(page:Page) {
  await expect(await page.request.post('/api/auth/login',{data:{email:fixtureEmail,password:'VHouse-demo-2026'}})).toBeOK();
  await page.goto('/en/profile/edit');
  await expect(page.getByRole('button',{name:'Change photo'})).toBeVisible();
}

async function savedBytes(page:Page) {
  const photo=await page.request.get('/api/makers/'+fixtureHandle+'/avatar');
  await expect(photo).toBeOK();
  return Buffer.from(await photo.body());
}

async function save(page:Page, fixture:Fixture) {
  const main=page.getByRole('main');
  await main.locator('input[type=file]').setInputFiles({name:fixture.name,mimeType:fixture.mimeType,buffer:fixture.buffer});
  await expect(main.locator('img[src^="data:image/"]')).toBeVisible();
  const result=page.waitForResponse(r=>r.url().endsWith('/api/auth/me')&&r.request().method()==='PATCH');
  await main.getByRole('button',{name:'Save changes'}).click();
  const response=await result;
  expect(response.status(),fixture.name).toBe(200);
  await expect(main.getByRole('status')).toHaveText('Profile saved.');
  const bytes=await savedBytes(page);
  const meta=await sharp(bytes).metadata();
  expect(['webp','jpeg']).toContain(meta.format);
  expect(meta.width).toBe(meta.height);
  expect(meta.width).toBeLessThanOrEqual(512);
  expect(bytes.length).toBeLessThanOrEqual(256*1024);
  expect(meta.exif).toBeUndefined();
  expect(meta.icc).toBeUndefined();
  expect(meta.xmp).toBeUndefined();
  expect(meta.pages??1).toBe(1);
  if(fixture.check)await fixture.check(bytes);
  const postData=response.request().postData()??'';
  if (fixture.name === 'high-detail.jpg') expect(postData.length).toBeGreaterThan(100*1024);
  console.log(JSON.stringify({format:fixture.name.replace(/^[^.]+/, 'synthetic'),sourceBytes:fixture.buffer.length,requestBytes:postData.length,publicBytes:bytes.length,status:response.status()}));
}

test('real profile picker normalizes raster formats and shows saved photos on desktop/mobile', async ({page})=>{
  test.setTimeout(120000);
  await login(page);
  for(const fixture of await fixtures()) await save(page,fixture);
  await page.setViewportSize({width:320,height:720});
  await page.reload();
  const portrait=page.getByRole('main').locator('img[src*="/avatar"]');
  await expect.poll(()=>portrait.evaluate((img:HTMLImageElement)=>img.naturalWidth)).toBeGreaterThan(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('profile photo failures keep current state and offer actionable retry or conversion', async ({page})=>{
  test.setTimeout(120000);
  await login(page);
  const main=page.getByRole('main'), picker=main.locator('input[type=file]');
  const photo=await sharp({create:{width:64,height:64,channels:3,background:'#405070'}}).jpeg().toBuffer();
  await save(page,{name:'baseline.jpg',mimeType:'image/jpeg',buffer:photo});
  const retained=await savedBytes(page);
  await picker.setInputFiles({name:'spoof.jpg',mimeType:'image/jpeg',buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')});
  await expect(main.getByRole('alert')).toContainText('format is not supported');
  await picker.setInputFiles({name:'truncated.jpeg',mimeType:'image/jpeg',buffer:Buffer.from([255,216,255,217])});
  await expect(main.getByRole('alert')).toContainText('could not be opened');
  // Signature deliberately claims a massive PNG before decode; no actual allocation.
  const bomb=Buffer.alloc(24);
  bomb.set([137,80,78,71,13,10,26,10]);bomb.write('IHDR',12);bomb.writeUInt32BE(100000,16);bomb.writeUInt32BE(100000,20);
  await picker.setInputFiles({name:'huge.png',mimeType:'image/png',buffer:bomb});
  await expect(main.getByRole('alert')).toContainText('too large');
  const directory=mkdtempSync(join(tmpdir(),'vhouse-avatar-size-'));
  try {
    const oversize=join(directory,'oversized.jpg');
    writeFileSync(oversize,Buffer.from([255,216,255]));
    truncateSync(oversize,20*1024*1024+1); // local file path avoids 20MB protocol serialization
    await picker.setInputFiles(oversize);
    await expect(main.getByRole('alert')).toContainText('20 MB');
  } finally {rmSync(directory,{recursive:true,force:true});}
  const heic=readFileSync(resolve('tests/fixtures/avatar-hevc-64.heic'));
  await picker.setInputFiles({name:'iPhone.HEIC',mimeType:'image/heic',buffer:heic});
  // Some devices can decode HEVC themselves. Our Linux Chrome/Sharp stack
  // cannot; verify either actual native preview or explicit HEIC fallback.
  await expect(main.locator('img[src^="data:image/"]').or(main.getByRole('alert').filter({hasText:'Export it as JPEG or PNG'}))).toBeVisible();
  console.log(JSON.stringify({format:'HEIC/HEVC',decoder:(await main.locator('img[src^="data:image/"]').count())?'available':'not available'}));
  const tiff=await sharp({create:{width:64,height:64,channels:3,background:'#202040'}}).tiff().toBuffer();
  await page.route('**/api/auth/me/avatar/prepare',route=>route.fulfill({status:503,json:{message:'The database is temporarily unavailable.'}}));
  await picker.setInputFiles({name:'scan.tiff',mimeType:'image/tiff',buffer:tiff});
  await expect(main.getByRole('alert')).toContainText('temporarily unavailable');
  await page.unroute('**/api/auth/me/avatar/prepare');
  const stalled = async (route: import('@playwright/test').Route) => {
    await new Promise(resolve=>setTimeout(resolve,16_000));
    await route.abort().catch(()=>{});
  };
  await page.route('**/api/auth/me/avatar/prepare',stalled);
  let savesWhilePreparing = 0;
  const recordSave = (request: import('@playwright/test').Request) => {
    if(request.url().endsWith('/api/auth/me') && request.method()==='PATCH') savesWhilePreparing++;
  };
  page.on('request', recordSave);
  await picker.setInputFiles({name:'scan.tiff',mimeType:'image/tiff',buffer:tiff});
  await expect(main.getByRole('button',{name:'Save changes'})).toBeDisabled();
  // The handler guard also rejects programmatic submit while the picker works.
  await main.locator('form').evaluate((form:HTMLFormElement)=>form.requestSubmit());
  await expect(main.getByRole('alert')).toContainText('Photo conversion took too long',{timeout:22_000});
  expect(savesWhilePreparing).toBe(0);
  page.off('request',recordSave);
  await expect(main.getByRole('button',{name:'Change photo'})).toBeEnabled();
  await page.unroute('**/api/auth/me/avatar/prepare',stalled);
  await picker.setInputFiles({name:'scan.tiff',mimeType:'image/tiff',buffer:tiff});
  await expect(main.locator('img[src^="data:image/"]')).toBeVisible();
  await picker.setInputFiles([]); // cancel must not discard an already-prepared preview
  await expect(main.locator('img[src^="data:image/"]')).toBeVisible();
  await page.route('**/api/auth/me',route=>route.request().method()==='PATCH'?route.fulfill({status:413}):route.fallback());
  await main.getByRole('button',{name:'Save changes'}).click();
  await expect(main.getByRole('alert')).toContainText('Choose a smaller photo');
  expect(await savedBytes(page)).toEqual(retained);
  await page.unroute('**/api/auth/me');
  const stalledSave=async(route:import('@playwright/test').Route)=>{
    if(route.request().method()!=='PATCH')return route.fallback();
    await new Promise(resolve=>setTimeout(resolve,21_000));
    await route.abort().catch(()=>{});
  };
  await page.route('**/api/auth/me',stalledSave);
  await main.getByRole('button',{name:'Save changes'}).click();
  await expect(main.getByRole('alert')).toContainText('Saving took too long',{timeout:26_000});
  await expect(main.locator('img[src^="data:image/"]')).toBeVisible();
  expect(await savedBytes(page)).toEqual(retained);
  await page.unroute('**/api/auth/me',stalledSave);
  await page.route('**/api/auth/me',route=>route.request().method()==='PATCH'?route.fulfill({status:401}):route.fallback());
  await main.getByRole('button',{name:'Save changes'}).click();
  await expect(main.getByRole('alert')).toContainText('Sign in again to save changes');
  await expect(main.locator('img[src^="data:image/"]')).toBeVisible();
  await page.unroute('**/api/auth/me');
  await main.getByRole('button',{name:'Save changes'}).click();
  await expect(main.getByRole('status')).toHaveText('Profile saved.');
  expect(await savedBytes(page)).not.toEqual(retained);
});

test('device-dependent JPEG XL and JPEG 2000 use the real native decoder or actionable fallback', async ({page})=>{
  await login(page);
  const main=page.getByRole('main'), picker=main.locator('input[type=file]');
  for(const [name,mimeType,source] of [['image.jxl','image/jxl','avatar-jpegxl.jxl'],['image.jp2','image/jp2','avatar-jp2.jp2']] as const) {
    const buffer=readFileSync(resolve('tests/fixtures',source));
    // Clients that implement these codecs get a normal avatar upload. No flag or
    // fake image decoding: inspect the actual installed browser's capabilities.
    const canDecode=await page.evaluate(async ({data,mime})=>{
      const blob=new Blob([new Uint8Array(data)],{type:mime});
      try {const bitmap=await createImageBitmap(blob);bitmap.close();return true;} catch {}
      const url=URL.createObjectURL(blob);
      try {const image=new Image();image.src=url;await image.decode();return true;} catch {return false;} finally {URL.revokeObjectURL(url);}
    },{data:[...buffer],mime:mimeType});
    if(canDecode) await save(page,{name,mimeType,buffer});
    else {
      await picker.setInputFiles({name,mimeType,buffer});
      await expect(main.getByRole('alert')).toContainText('Convert it to JPEG or PNG');
      console.log(JSON.stringify({format:name.split('.').at(-1),decoder:'not available',fallback:'visible'}));
    }
  }
});

test('a stale profile form saving unrelated details does not overwrite a newer avatar', async ({page})=>{
  await login(page);
  const other = await page.context().newPage();
  try {
    await other.goto('/en/profile/edit');
    await expect(other.getByLabel('Short description')).toBeVisible();
    const image=await sharp({create:{width:64,height:64,channels:3,background:'#125DA1'}}).jpeg().toBuffer();
    await save(page,{name:'updated.jpg',mimeType:'image/jpeg',buffer:image});
    const changed=await savedBytes(page);
    await other.getByLabel('Short description').fill('Synthetic unrelated profile edit');
    await other.getByRole('button',{name:'Save changes'}).click();
    await expect(other.getByRole('main').getByRole('status')).toHaveText('Profile saved.');
    expect(await savedBytes(page)).toEqual(changed);
    await other.reload();
    await expect.poll(()=>other.getByRole('main').locator('img[src*="/avatar"]').evaluate((img:HTMLImageElement)=>img.naturalWidth)).toBeGreaterThan(0);
  } finally {await other.close();}
});

test('stale profile editor cannot save an old account photo into a different signed-in account', async({page})=>{
  await login(page);
  const main=page.getByRole('main');
  const image=await sharp({create:{width:64,height:64,channels:3,background:'#7D33B1'}}).jpeg().toBuffer();
  await main.locator('input[type=file]').setInputFiles({name:'stale-photo.jpg',mimeType:'image/jpeg',buffer:image});
  await expect(main.locator('img[src^="data:image/"]')).toBeVisible();
  // Another tab/session replaces the shared cookie before this form submits.
  await expect(await page.request.post('/api/auth/login',{data:{email:'review-avatar-peer@example.test',password:'VHouse-demo-2026'}})).toBeOK();
  const before=await (await page.request.get('/api/auth/me')).json();
  expect(before.handle).toBe('review-avatar-peer');
  const result=page.waitForResponse(r=>r.url().endsWith('/api/auth/me')&&r.request().method()==='PATCH');
  await main.getByRole('button',{name:'Save changes'}).click();
  expect((await result).status()).toBe(409);
  await expect(main.getByRole('alert')).toContainText('Reload your profile before saving');
  expect(await (await page.request.get('/api/auth/me')).json()).toEqual(before);
  await expect(main.locator('img[src^="data:image/"]')).toBeVisible();
});


test('stalled native decoding releases the picker and disposes a late bitmap without saving', async({page})=>{
  await login(page);
  const baseline=await sharp({create:{width:64,height:64,channels:3,background:'#124455'}}).jpeg().toBuffer();
  await expect(await page.request.patch('/api/auth/me',{data:{avatar:{data:baseline.toString('base64')}}})).toBeOK();
  const before=await savedBytes(page);
  await page.reload();
  await expect(page.getByRole('button',{name:'Change photo'})).toBeVisible();
  // Stall only the selected photo's decoder, not framework startup.
  await page.evaluate(()=>{
    const state=window as Window & { photoBitmapClosed?: boolean };
    window.createImageBitmap=()=>new Promise<ImageBitmap>(resolve=>{
      setTimeout(()=>resolve({close(){state.photoBitmapClosed=true;}} as ImageBitmap),16_000);
    });
  });
  const main=page.getByRole('main');
  const image=await sharp({create:{width:64,height:64,channels:3,background:'#551234'}}).jpeg().toBuffer();
  await main.locator('input[type=file]').setInputFiles({name:'delayed.jpg',mimeType:'image/jpeg',buffer:image});
  await expect(main.getByRole('button',{name:'Save changes'})).toBeDisabled();
  await expect(main.getByRole('alert')).toContainText('Preparing this photo took too long',{timeout:22_000});
  await expect(main.getByRole('button',{name:'Change photo'})).toBeEnabled();
  await expect(main.locator('img[src^="data:image/"]')).toHaveCount(0);
  await expect.poll(()=>page.evaluate(()=>(window as Window & {photoBitmapClosed?:boolean}).photoBitmapClosed)).toBe(true);
  expect(await savedBytes(page)).toEqual(before);
});
