import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { startTestApp } from './test-app';
import { registerAccount, verificationMailbox } from './auth-helpers';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';

test('fictional project gallery and profile avatar MCP audit',{timeout:120000},async t=>{
 process.env.NODE_ENV='test';
 const {base}=await startTestApp(t);
 const mailbox=verificationMailbox(t);
 async function request(path:string,method='GET',body?:unknown,cookie=''){
   return fetch(base+path,{method,headers:{Host:'localhost:3000',...(body===undefined?{}:{'Content-Type':'application/json'}),...(cookie?{Cookie:cookie}:{})},body:body===undefined?undefined:JSON.stringify(body)});
 }
 const cookie=await registerAccount(mailbox,(p,b)=>request(p,'POST',b),{handle:'media-audit',email:'media-audit@example.test',name:'Fictional media audit',password:'fictional-test-only-password-123'});
 const key=await (await request('/agent/api-keys','POST',{name:'fictional-media-test'},cookie)).json();
 const client=new Client({name:'local-media-audit',version:'1'});
 await client.connect(new StreamableHTTPClientTransport(new URL(base+'/mcp'),{requestInit:{headers:{Authorization:'Bearer '+key.token}}}));
 t.after(()=>client.close());
 async function call(name:string,args:Record<string,unknown>={}){
   const result=await client.callTool({name,arguments:args});const block=(result.content as any[])[0];
   let data; try{data=JSON.parse(block.text)}catch{data=block.text;} return {error:!!result.isError,data};
 }
 const payload={name:'Fictional gallery project',tagline:'Local media fixture',description:'Fictional isolated project with media added after draft creation.',stage:'building',tags:['MCP'],language:'en',translations:{fa:{name:'پروژهٔ گالری خیالی',tags:['MCP'],tagline:'نمونهٔ محلی تصویر',description:'پروژهٔ خیالی که تصویرش بعد از پیش‌نویس اضافه می‌شود.'},ru:{name:'Вымышленная галерея',tags:['MCP'],tagline:'Локальный пример с изображениями',description:'Вымышленный проект, изображения добавлены после черновика.'}}};
 const draft=await call('prepare_project',{requestKey:'media-audit-1',data:payload});
 assert.equal(draft.error,false);assert.equal(draft.data.imageCount,0);assert.equal(draft.data.screenshotCount,0);assert.equal(draft.data.hasIcon,false);
 assert.match(draft.data.nextStep,/read_draft_status/);
 assert.equal((await call('read_draft_status',{draftId:draft.data.id})).data.telegramInvite,undefined);
 const blocked=await request('/agent/drafts/'+draft.data.id+'/confirm','POST',{revision:1},cookie);
 assert.equal(blocked.status,400);
 const pending=await (await request('/agent/drafts/'+draft.data.id,'GET',undefined,cookie)).json();
 assert.equal(pending.status,'pending');assert.equal(pending.revision,1);
 const privateMarker='Synthetic private EXIF marker';
 const exif={IFD0:{Artist:privateMarker},IFD3:{GPSLatitudeRef:'N',GPSLatitude:'1/1 2/1 3/1',GPSLongitudeRef:'E',GPSLongitude:'4/1 5/1 6/1'}};
 const avatar=await sharp({create:{width:64,height:64,channels:3,background:'#3453A3'}}).withExif(exif).webp().toBuffer();
 const cover=await sharp({create:{width:120,height:80,channels:3,background:'#196B5E'}}).withMetadata({orientation:6}).withExifMerge(exif).jpeg().toBuffer();
 const mobile=await sharp({create:{width:80,height:120,channels:3,background:'#E89744'}}).withExif(exif).webp().toBuffer();
 for (const source of [avatar,cover,mobile]) assert.ok((await sharp(source).metadata()).exif?.includes(Buffer.from(privateMarker)));
 assert.equal((await sharp(cover).metadata()).orientation,6);
 const markerOnly=Buffer.from([255,216,255,217]).toString('base64');
 const invalidAttachment=await call('attach_project_draft_images',{draftId:draft.data.id,images:[{data:markerOnly,kind:'cover'}]});
 assert.equal(invalidAttachment.error,true);
 const invalidAvatar=await call('prepare_profile',{requestKey:'media-invalid-avatar',data:{avatar:{data:markerOnly}}});
 assert.equal(invalidAvatar.error,true);
 const iconOnly = await call('prepare_project',{requestKey:'media-icon-only',data:{...payload,name:'Icon-only fixture',images:[{data:avatar.toString('base64'),kind:'icon'}]}});
 assert.equal(iconOnly.error,false);
 assert.equal(iconOnly.data.imageCount,1);
 assert.equal(iconOnly.data.screenshotCount,0);
 assert.equal(iconOnly.data.hasIcon,true);
 const iconBlocked=await request('/agent/drafts/'+iconOnly.data.id+'/confirm','POST',{revision:iconOnly.data.revision},cookie);
 assert.equal(iconBlocked.status,400);
 const ready=await call('attach_project_draft_images',{draftId:iconOnly.data.id,images:[{data:mobile.toString('base64'),kind:'mobile'}]});
 assert.equal(ready.error,false);
 assert.equal(ready.data.imageCount,2);assert.equal(ready.data.screenshotCount,1);assert.equal(ready.data.hasIcon,true);
 const repeated=await call('attach_project_draft_images',{draftId:iconOnly.data.id,images:[{data:mobile.toString('base64'),kind:'mobile'}]});
 assert.equal(repeated.data.revision,ready.data.revision);assert.equal(repeated.data.screenshotCount,1);
 const attached=await call('attach_project_draft_images',{draftId:draft.data.id,images:[{data:cover.toString('base64'),kind:'cover'},{data:mobile.toString('base64'),kind:'mobile'}]});
 assert.equal(attached.error,false);assert.equal(attached.data.imageCount,2);assert.equal(attached.data.screenshotCount,2);assert.equal(attached.data.hasIcon,false);assert.equal(attached.data.revision,2);
 const privateDraft=await (await request('/agent/drafts/'+draft.data.id,'GET',undefined,cookie)).json();
 assert.equal(privateDraft.payload.images[0].data,cover.toString('base64'),'raw review draft remains unchanged');
 const applied=await request('/agent/drafts/'+draft.data.id+'/confirm','POST',{revision:2},cookie);
 assert.equal(applied.status,201);
 const published=await call('read_draft_status',{draftId:draft.data.id});
 assert.equal(published.data.telegramInvite.url,'https://t.me/vhousegroup');
 assert.match(published.data.telegramInvite.message,/feedback/);
 const appliedData=await applied.json();
 const slug=appliedData.url.split('/').at(-1);
 const project=(await call('read_my_project',{slug})).data;
 assert.deepEqual(project.images.map((x:any)=>x.kind),['cover','mobile']);
 const imageResults=[];
 for (const x of project.images) {
   const resp=await request(x.url.replace(/^\/api\//,'/'));
   const file=Buffer.from(await resp.arrayBuffer());
   const m=await sharp(file).metadata();
   assert.equal(m.exif,undefined);
   assert.equal(m.icc,undefined);
   assert.equal(m.xmp,undefined);
   assert.equal(m.iptc,undefined);
   assert.equal(file.includes(Buffer.from(privateMarker)),false);
   assert.ok(file.length<=512*1024);
   imageResults.push({status:resp.status,mime:resp.headers.get('content-type'),width:m.width,height:m.height});
 }
 assert.deepEqual(imageResults,[
   {status:200,mime:'image/jpeg',width:80,height:120},
   {status:200,mime:'image/webp',width:80,height:120},
 ],'orientation is applied, format and aspect ratio preserved');
 const edit=await request('/projects/'+slug,'PATCH',{...payload,images:project.images.map(({id,kind}:any)=>({id,kind}))},cookie);
 assert.equal(edit.status,200);
 assert.deepEqual((await edit.json()).images.map(({id}:any)=>id),project.images.map(({id}:any)=>id),'existing image IDs are preserved');
 const profile=await call('prepare_profile',{requestKey:'media-profile-1',data:{avatar:{data:avatar.toString('base64')}}});
 assert.equal(profile.error,false);
 const profileApproved=await request('/agent/drafts/'+profile.data.id+'/confirm','POST',{revision:profile.data.revision},cookie);
 assert.equal(profileApproved.status,201);
 const avatarResp=await request('/makers/media-audit/avatar');
 const avatarBytes=Buffer.from(await avatarResp.arrayBuffer());
 const avatarMetadata=await sharp(avatarBytes).metadata();
 assert.equal(avatarMetadata.exif,undefined);
 assert.equal(avatarMetadata.icc,undefined);
 assert.equal(avatarMetadata.xmp,undefined);
 assert.equal(avatarBytes.includes(Buffer.from(privateMarker)),false);
 assert.ok(avatarBytes.length<=256*1024);
 assert.deepEqual([avatarMetadata.width,avatarMetadata.height],[64,64]);
 const updatedProfile=await call('read_my_profile');
 console.log('MEDIA results',{initialImageCount:draft.data.imageCount,blockedStatus:blocked.status,draftStatus:pending.status,draftRevision:pending.revision,attachedCount:attached.data.imageCount,attachedRevision:attached.data.revision,approved:applied.status,images:imageResults,profileApproved:profileApproved.status,profileMime:updatedProfile.data.avatarMimeType,avatarHttp:avatarResp.status,avatarSize:[avatarMetadata.width,avatarMetadata.height]});
 assert.equal(avatarResp.status,200);assert.equal(updatedProfile.data.avatarMimeType,'image/webp');
});
