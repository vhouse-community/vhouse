import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { startTestApp } from './test-app';
import { registerAccount, verificationMailbox } from './auth-helpers';
import { createProfilePhotoGate } from '../src/media-validation';

test('profile accepts a valid high-detail JPEG within its documented 256KiB limit', {timeout: 120000}, async t => {
  const {base}=await startTestApp(t);
  const mailbox=verificationMailbox(t);
  const request=(path:string,method='GET',body?:unknown,cookie='')=>fetch(base+path,{method,headers:{Host:'localhost:3000',...(body===undefined?{}:{'Content-Type':'application/json'}),...(cookie?{Cookie:cookie}:{})},body:body===undefined?undefined:JSON.stringify(body)});
  const cookie=await registerAccount(mailbox,(p,b)=>request(p,'POST',b),{handle:'avatar-fixture',name:'Avatar fixture',email:'avatar-fixture@example.test',password:'fixture-password-123'});
  const photo = await sharp(randomBytes(448*448*3), {raw:{width:448,height:448,channels:3}}).jpeg({quality:92}).toBuffer();
  const payload = {avatar:{data:photo.toString('base64')}};
  assert.ok(photo.length<256*1024 && JSON.stringify(payload).length>100*1024);
  const response=await request('/auth/me','PATCH',payload,cookie);
  t.diagnostic(JSON.stringify({rawBytes:photo.length,requestBytes:JSON.stringify(payload).length,status:response.status}));
  assert.equal(response.status,200);
  assert.equal((await request('/auth/me','PATCH',{avatar:{data:Buffer.alloc(300*1024).toString('base64')}},cookie)).status,400,'canonical limit stays 256 KiB');
  assert.equal((await request('/auth/me','PATCH',{avatar:{data:'A'.repeat(600*1024)}},cookie)).status,413,'route parser remains bounded');
  // Conversions never mutate the saved profile and can only run for a signed-in maker.
  const raster=sharp({create:{width:96,height:64,channels:3,background:'#3566A1'}});
  const tiff=await raster.clone().tiff().toBuffer();
  const avif=await raster.clone().avif().toBuffer();
  assert.equal((await request('/auth/me/avatar/prepare','POST',{data:tiff.toString('base64')})).status,401);
  assert.equal((await request('/auth/me/avatar/prepare','POST',{data:'A'.repeat(4*1024*1024+20_000)})).status,401,'unauthenticated oversized request rejected before enlarged parser');
  for(const [kind,source] of [['TIFF',tiff],['AVIF',avif]] as const){
    const converted=await request('/auth/me/avatar/prepare','POST',{data:source.toString('base64')},cookie);
    assert.equal(converted.status,200,kind);
    const {data}=await converted.json();
    const meta=await sharp(Buffer.from(data,'base64')).metadata();
    assert.equal(meta.format,'webp');
    assert.deepEqual([meta.width,meta.height],[64,64]);
    assert.equal(meta.exif,undefined);
    t.diagnostic(JSON.stringify({conversion:kind,status:converted.status}));
  }
  const colors=Buffer.alloc(96*64*3);
  for(let y=0;y<64;y++)for(let x=0;x<96;x++) colors.set(x<48?[240,0,0]:[0,0,240],(y*96+x)*3);
  const oriented=await sharp(colors,{raw:{width:96,height:64,channels:3}}).withMetadata({orientation:6}).tiff().toBuffer();
  const orientation=await request('/auth/me/avatar/prepare','POST',{data:oriented.toString('base64')},cookie);
  assert.equal(orientation.status,200);
  const rotated=Buffer.from((await orientation.json()).data,'base64');
  const top=await sharp(rotated).extract({left:32,top:8,width:1,height:1}).removeAlpha().raw().toBuffer();
  const bottom=await sharp(rotated).extract({left:32,top:55,width:1,height:1}).removeAlpha().raw().toBuffer();
  assert.ok(top[0]>top[2]*3 && bottom[2]>bottom[0]*3,'server conversion applies display orientation');
  assert.equal((await sharp(rotated).metadata()).exif,undefined);
  const huge=await sharp({create:{width:6500,height:6500,channels:3,background:'#101010'}}).tiff({compression:'deflate'}).toBuffer();
  assert.ok(huge.length<3*1024*1024);
  assert.equal((await request('/auth/me/avatar/prepare','POST',{data:huge.toString('base64')},cookie)).status,400,'decoded pixel cap applies to real compressed source');
  assert.equal((await request('/auth/me/avatar/prepare','POST',{data:Buffer.alloc(3*1024*1024+1).toString('base64')},cookie)).status,400,'raw source cap remains bounded');
  const heic=readFileSync(resolve(__dirname,'../../../tests/fixtures/avatar-hevc-64.heic'));
  const heicMeta=await sharp(heic).metadata();
  assert.equal(heicMeta.format,'heif'); assert.equal(heicMeta.compression,'hevc');
  const hevc=await request('/auth/me/avatar/prepare','POST',{data:heic.toString('base64')},cookie);
  // Bundled Sharp/libheif is AVIF-only; a native deployment with a real HEVC
  // decoder may safely succeed. Either way, no raw HEIC becomes public.
  if (hevc.ok) {
    const {data}=await hevc.json();
    assert.equal((await sharp(Buffer.from(data,'base64')).metadata()).format,'webp');
  } else {
    assert.equal(hevc.status,400);
    assert.match(JSON.stringify(await hevc.json()),/HEIC\/HEIF.*JPEG or PNG/);
  }
  t.diagnostic(JSON.stringify({conversion:'HEIC/HEVC',status:hevc.status}));
  const svg=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
  assert.equal((await request('/auth/me/avatar/prepare','POST',{data:svg.toString('base64')},cookie)).status,400);
  assert.equal((await request('/auth/me/avatar/prepare','POST',{data:Buffer.from([0x49,0x49,0x2a,0]).toString('base64')},cookie)).status,400);
  const publicPhoto=await request('/makers/avatar-fixture/avatar');
  assert.equal(publicPhoto.status,200);
  const metadata=await sharp(Buffer.from(await publicPhoto.arrayBuffer())).metadata();
  assert.deepEqual([metadata.width,metadata.height],[448,448]);
  assert.equal(metadata.exif,undefined);
  const mismatch = await request('/auth/me','PATCH',{expectedHandle:'another-fixture',avatar:null},cookie);
  assert.equal(mismatch.status,409);
  const unchanged = await request('/auth/me','PATCH',{expectedHandle:'avatar-fixture',bio:'Unrelated edit'},cookie);
  assert.equal(unchanged.status,200);
  const retained=await request('/makers/avatar-fixture/avatar');
  assert.equal(retained.status,200);
  assert.equal((await sharp(Buffer.from(await retained.arrayBuffer())).metadata()).width,448);
  const removed = await request('/auth/me','PATCH',{avatar:null},cookie);
  assert.equal(removed.status,200);
  assert.equal((await request('/makers/avatar-fixture/avatar')).status,404);
});

test('photo conversion gate releases on completion and decode failure, caps concurrent work', async()=>{
  const gate=createProfilePhotoGate(2);
  let release!:()=>void;
  const held = new Promise<void>(resolve=>{release=resolve});
  const first=gate(async()=>{await held;return 'one'});
  const second=gate(async()=>{await held;throw new Error('synthetic decode failure')});
  await assert.rejects(gate(async()=>{throw new Error('must not enter')}), /busy/);
  release();
  assert.equal(await first,'one');
  await assert.rejects(second,/synthetic decode failure/);
  assert.equal(await gate(async()=> 'released'),'released');
});
