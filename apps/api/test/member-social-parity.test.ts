import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { startTestApp } from './test-app';
import { Database } from '../src/database';
import { AgentApiKeys } from '../src/agent-api-keys';
import { registerAccount, verificationMailbox } from './auth-helpers';

test('member MCP parity: reviewed help, discussion, group and social actions; explicit own inbox acknowledgement', {timeout:120_000},async t=>{
  process.env.NODE_ENV='test';
  const {app,base}=await startTestApp(t),db=app.get(Database),mailbox=verificationMailbox(t);
  async function request(path:string,method='GET',body?:unknown,cookie?:string,token?:string) {
    return fetch(base+path,{method,headers:{Host:'localhost:3000',...(cookie?{Cookie:cookie}:{}),...(token?{Authorization:'Bearer '+token}:{}),...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)});
  }
  async function account(handle:string,allowInbox=false) {
    const cookie=await registerAccount(mailbox,(path,body)=>request(path,'POST',body),{handle,name:handle,email:handle+'@example.test',password:'test-password-123'});
    const user=await db.user.findUniqueOrThrow({where:{handle}});
    const {token}=await app.get(AgentApiKeys).create(user.id,{name:'Fictional parity fixture',allowInbox});
    const client=new Client({name:'parity-fixture',version:'1'});
    await client.connect(new StreamableHTTPClientTransport(new URL(base+'/mcp'),{requestInit:{headers:{Authorization:'Bearer '+token}}}));
    t.after(()=>client.close());
    return {cookie,user,token,client};
  }
  const owner=await account('parity-owner'), peer=await account('parity-peer',true), third=await account('parity-third');
  const ordinary=(await owner.client.listTools()).tools.map(tool=>tool.name);
  for(const tool of ['prepare_help_request','prepare_discussion','prepare_group_post','prepare_group_membership','prepare_follow_maker','prepare_bookmark_post','read_group_members','read_maker_connections']) assert.ok(ordinary.includes(tool),tool);
  assert.ok(!ordinary.includes('prepare_mark_notification_read'));
  assert.ok((await peer.client.listTools()).tools.some(tool=>tool.name==='prepare_mark_notification_read'));
  assert.ok(!ordinary.some(tool=>/prepare_(?:vote|send_message)|confirm|mark_all/.test(tool)));
  async function call(client:Client,name:string,args:Record<string,unknown>={},error=false) {
    const result=await client.callTool({name,arguments:args});
    assert.equal(Boolean(result.isError),error,JSON.stringify(result));
    return JSON.parse((result.content as {text:string}[])[0].text);
  }
  const prepare=(client:Client,kind:string,key:string,data:unknown,error=false)=>call(client,'prepare_'+kind,{requestKey:key,data},error);
  const confirm=(who:typeof owner,draft:{id:string},revision=1)=>request('/agent/drafts/'+draft.id+'/confirm','POST',{revision},who.cookie);
  async function approve(who:typeof owner,draft:{id:string},revision=1) {
    const r=await confirm(who,draft,revision);assert.equal(r.status,201,await r.clone().text());return r.json();
  }

  const help=await prepare(peer.client,'help_request','help-public-fixture',{title:'Need test help',body:'Could someone review this fictional local test?'});
  const same=await prepare(peer.client,'help_request','help-public-fixture',{title:'Need test help',body:'Could someone review this fictional local test?'});
  assert.equal(same.id,help.id); assert.equal(await db.post.count(),0);
  await prepare(peer.client,'help_request','help-public-fixture',{title:'Changed help',body:'Different fictional test request.'},true);
  assert.equal((await confirm(owner,help)).status,404);
  assert.equal((await request('/agent/drafts/'+help.id+'/confirm','POST',{revision:1},undefined,peer.token)).status,401);
  const helpReview=(await(await request('/agent/drafts/'+help.id,'GET',undefined,peer.cookie)).json()).payload;
  assert.equal(helpReview.projectTarget,null);
  assert.equal((await request('/agent/drafts/'+help.id,'PATCH',{revision:1,payload:{...helpReview,projectSlug:'other-target'}},peer.cookie)).status,409);
  const {postId:helpId}=await approve(peer,help);
  const helpPost=await db.post.findUniqueOrThrow({where:{id:helpId}});
  assert.equal(helpPost.topic,'help'); assert.equal(helpPost.kind,'discussion'); assert.equal(helpPost.makerId,peer.user.id); assert.equal(helpPost.projectId,null);
  assert.equal((await call(owner.client,'search_community',{kind:'help'})).items[0].id,helpId);
  const discussion=await prepare(owner.client,'discussion','idea-public-fixture',{title:'Fictional idea',body:'A fictional general idea shared for tests.',topic:'idea'});
  const {postId:ideaId}=await approve(owner,discussion);
  assert.equal((await db.post.findUniqueOrThrow({where:{id:ideaId}})).topic,'idea');

  const image=(await sharp({create:{width:120,height:80,channels:3,background:'#334455'}}).jpeg().toBuffer()).toString('base64');
  const projectResponse=await request('/projects','POST',{name:'Parity Fixture',tagline:'Public parity project',description:'Fictional local fixture for optional help targets.',category:'dev',businessModel:'subscription',businessCategory:'developer-tools',stage:'building',tags:['fixture'],website:'https://example.test/',images:[{data:image,kind:'cover'}]},owner.cookie);
  assert.equal(projectResponse.status,201,await projectResponse.clone().text());
  const project=await projectResponse.json();
  const projectHelp=await prepare(peer.client,'help_request','linked-help-fixture',{projectSlug:project.slug,title:'Linked project help',body:'A public request linked to an existing project.'});
  const linkedReview=(await(await request('/agent/drafts/'+projectHelp.id,'GET',undefined,peer.cookie)).json()).payload;
  assert.equal(linkedReview.projectTarget.name,'Parity Fixture');
  assert.equal(linkedReview.projectTarget.destination,'http://localhost:3000/projects/'+project.slug);
  await db.project.update({where:{slug:project.slug},data:{name:'Parity Fixture updated'}});
  assert.equal((await confirm(peer,projectHelp)).status,409);
  const refreshed=await request('/agent/drafts/'+projectHelp.id,'PATCH',{revision:1,payload:{...linkedReview,projectTarget:{name:'Forged target'}}},peer.cookie);
  assert.equal(refreshed.status,200,await refreshed.clone().text());assert.equal((await refreshed.json()).payload.projectTarget.name,'Parity Fixture updated');
  const {postId:linkedHelpId}=await approve(peer,projectHelp,2);
  assert.equal((await db.post.findUniqueOrThrow({where:{id:linkedHelpId}})).projectId,(await db.project.findUniqueOrThrow({where:{slug:project.slug}})).id);

  const group=await db.communityGroup.create({data:{slug:'parity-group',name:'Parity Group',description:'A public fictional group',kind:'peer',capacity:2,ownerId:owner.user.id,members:{create:{userId:owner.user.id}}}});
  await prepare(peer.client,'group_post','no-membership-post',{groupSlug:group.slug,title:'No membership',body:'Cannot post before joining.'},true);
  await prepare(owner.client,'group_membership','owner-cannot-leave',{groupSlug:group.slug,operation:'leave'},true);
  const join=await prepare(peer.client,'group_membership','join-fixture',{groupSlug:group.slug,operation:'join'});
  const joinReview=(await (await request('/agent/drafts/'+join.id,'GET',undefined,peer.cookie)).json()).payload;
  assert.equal(joinReview.socialTarget.name,group.name);assert.equal(joinReview.operation,'join');
  assert.equal(await db.groupMember.count({where:{groupId:group.id}}),1);
  assert.equal((await request('/agent/drafts/'+join.id,'PATCH',{revision:1,payload:{...joinReview,operation:'leave'}},peer.cookie)).status,409);
  const futureJoin=await prepare(third.client,'group_membership','future-join-fixture',{groupSlug:group.slug,operation:'join'});
  assert.equal((await approve(peer,join)).joined,true);
  assert.equal((await confirm(third,futureJoin)).status,400,'capacity rechecked on browser approval');
  assert.equal(await db.groupMember.count({where:{groupId:group.id}}),2);
  const page1=await call(peer.client,'read_group_members',{slug:group.slug,limit:1});
  const page2=await call(peer.client,'read_group_members',{slug:group.slug,limit:1,cursor:page1.nextCursor});
  assert.equal(page1.items.length,1);assert.equal(page2.items.length,1);assert.equal(page2.nextCursor,null);
  assert.deepEqual([page1.items[0].handle,page2.items[0].handle].sort(),[owner.user.handle,peer.user.handle].sort());
  assert.ok(!JSON.stringify(page1).includes('@example.test'));
  assert.ok(!('id' in page1.items[0]));
  const groupPost=await prepare(peer.client,'group_post','group-post-fixture',{groupSlug:group.slug,title:'Fictional group post',body:'This is a local group post draft.'});
  const postReview=(await(await request('/agent/drafts/'+groupPost.id,'GET',undefined,peer.cookie)).json()).payload;
  assert.equal(postReview.socialTarget.name,group.name);assert.equal(await db.post.count({where:{groupId:group.id}}),0);
  const edit=await request('/agent/drafts/'+groupPost.id,'PATCH',{revision:1,payload:{...postReview,title:'Edited group title',socialTarget:{name:'Fake destination'}}},peer.cookie);
  assert.equal(edit.status,200,await edit.clone().text());assert.equal((await edit.json()).payload.socialTarget.name,group.name);
  assert.equal((await confirm(peer,groupPost)).status,409);
  const {postId:groupPostId}=await approve(peer,groupPost,2);
  assert.equal((await db.post.findUniqueOrThrow({where:{id:groupPostId}})).title,'Edited group title');
  const pending=await prepare(peer.client,'group_post','stale-membership-post',{groupSlug:group.slug,title:'Stale group post',body:'This must not publish after leaving.'});
  const leave=await prepare(peer.client,'group_membership','leave-fixture',{groupSlug:group.slug,operation:'leave'});
  assert.equal((await approve(peer,leave)).joined,false);
  assert.equal((await confirm(peer,pending)).status,403);
  assert.equal(await db.post.count({where:{groupId:group.id}}),1);
  assert.equal((await approve(third,futureJoin)).joined,true,'new capacity permits same reviewed request');

  const follow=await prepare(peer.client,'follow_maker','follow-fixture',{handle:owner.user.handle,operation:'follow'});
  assert.equal(await db.follow.count(),0);
  const followReview=(await(await request('/agent/drafts/'+follow.id,'GET',undefined,peer.cookie)).json()).payload;
  assert.equal(followReview.socialTarget.name,'parity-owner (@parity-owner)');
  assert.match(followReview.socialTarget.notification,/notifies/);
  assert.equal((await approve(peer,follow)).followed,true);
  const repeatFollow=await prepare(peer.client,'follow_maker','follow-fixture-second',{handle:owner.user.handle,operation:'follow'});
  assert.equal((await approve(peer,repeatFollow)).followed,true);
  const followNotice=await db.notification.findMany({where:{userId:owner.user.id,text:'parity-peer followed you'}});
  assert.equal(followNotice.length,1);
  const followThird=await prepare(third.client,'follow_maker','third-follow-fixture',{handle:owner.user.handle,operation:'follow'});
  await approve(third,followThird);
  const followers1=await call(owner.client,'read_maker_connections',{handle:owner.user.handle,direction:'followers',limit:1});
  const followers2=await call(peer.client,'read_maker_connections',{handle:owner.user.handle,direction:'followers',limit:1,cursor:followers1.nextCursor});
  assert.equal(followers2.nextCursor,null);
  assert.deepEqual([followers1.items[0].handle,followers2.items[0].handle].sort(),[peer.user.handle,third.user.handle].sort());
  assert.equal((await call(owner.client,'read_maker_connections',{handle:peer.user.handle,direction:'following'})).items[0].handle,owner.user.handle);
  assert.ok(!JSON.stringify(followers1).includes('@example.test'));
  const unfollow=await prepare(peer.client,'follow_maker','unfollow-fixture',{handle:owner.user.handle,operation:'unfollow'});
  assert.equal((await approve(peer,unfollow)).followed,false);

  const save=await prepare(peer.client,'bookmark_post','bookmark-fixture',{postId:ideaId,operation:'save'});
  assert.equal(await db.bookmark.count(),0);
  assert.equal((await approve(peer,save)).saved,true);
  const remove=await prepare(peer.client,'bookmark_post','bookmark-remove-fixture',{postId:ideaId,operation:'remove'});
  assert.equal((await approve(peer,remove)).saved,false);
  assert.equal(await db.bookmark.count(),0);
  const staleBookmark=await prepare(peer.client,'bookmark_post','bookmark-hidden-fixture',{postId:ideaId,operation:'save'});
  await db.post.update({where:{id:ideaId},data:{hidden:true}});
  assert.equal((await confirm(peer,staleBookmark)).status,404);
  assert.equal(await db.bookmark.count(),0);
  await prepare(peer.client,'bookmark_post','cannot-bookmark-hidden',{postId:ideaId,operation:'save'},true);

  const privateNotice=await db.notification.create({data:{userId:peer.user.id,text:'Private fictional reminder',href:'/dashboard'}});
  const otherNotice=await db.notification.create({data:{userId:third.user.id,text:'Other private fixture',href:'/dashboard'}});
  const inbox=await call(peer.client,'read_my_notifications');
  assert.ok(inbox.items.some((item:{id:string})=>item.id===privateNotice.id));
  assert.equal((await db.notification.findUniqueOrThrow({where:{id:privateNotice.id}})).read,false);
  await prepare(peer.client,'mark_notification_read','other-inbox-fixture',{notificationId:otherNotice.id,operation:'mark_read'},true);
  await prepare(peer.client,'mark_notification_read','bulk-inbox-fixture',{notificationId:'all',operation:'mark_read'},true);
  assert.equal((await db.notification.findUniqueOrThrow({where:{id:otherNotice.id}})).read,false);
  const mark=await prepare(peer.client,'mark_notification_read','read-inbox-fixture',{notificationId:privateNotice.id,operation:'mark_read'});
  assert.ok(!JSON.stringify(mark).includes(privateNotice.text));
  assert.equal((await db.notification.findUniqueOrThrow({where:{id:privateNotice.id}})).read,false);
  assert.equal((await confirm(owner,mark)).status,404);
  assert.equal((await request('/agent/drafts/'+mark.id+'/confirm','POST',{revision:1},undefined,peer.token)).status,401);
  assert.equal((await approve(peer,mark)).read,true);
  assert.equal((await approve(peer,mark)).read,true);
  assert.ok(!(await call(peer.client,'read_my_notifications')).items.some((item:{id:string})=>item.id===privateNotice.id));
  assert.ok((await call(peer.client,'read_my_notifications',{unreadOnly:false})).items.some((item:{id:string;read:boolean})=>item.id===privateNotice.id&&item.read));
});
