import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { startTestApp } from './test-app';
import { Database } from '../src/database';
import { AgentApiKeys } from '../src/agent-api-keys';
import { registerAccount, verificationMailbox } from './auth-helpers';
import { tehranDay } from '../src/time';

test('ordinary MCP: bounded public discovery, real analytics, reviewed community actions and stale-safe partial project updates', { timeout: 120_000 }, async t => {
  process.env.NODE_ENV = 'test';
  const { app, base } = await startTestApp(t);
  const db = app.get(Database);
  const mailbox = verificationMailbox(t);
  async function request(path: string, method = 'GET', body?: unknown, cookie?: string, token?: string) {
    return fetch(base + path, { method, headers: { Host: 'localhost:3000', ...(cookie ? { Cookie: cookie } : {}), ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(body === undefined ? {} : {'Content-Type':'application/json'}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  }
  async function account(handle: string, allowInbox = false) {
    const cookie = await registerAccount(mailbox, (path, body) => request(path, 'POST', body), { handle, name: handle, email: handle + '@example.test', password: 'test-password-123' });
    const user = await db.user.findUniqueOrThrow({where: {handle}});
    const key = await app.get(AgentApiKeys).create(user.id, {name: 'MCP fixture', ...(allowInbox?{allowInbox:true}:{})});
    return {cookie, user, token:key.token};
  }
  const maker = await account('member-maker'), peer = await account('member-peer', true);
  const makeClient = async (token: string) => {
    const client = new Client({name:'member-fixture',version:'1'});
    await client.connect(new StreamableHTTPClientTransport(new URL(base+'/mcp'), {requestInit:{headers:{Authorization:'Bearer '+token}}}));
    t.after(() => client.close());
    return client;
  };
  const makerClient = await makeClient(maker.token), peerClient = await makeClient(peer.token);
  const list = await makerClient.listTools();
  for (const name of ['list_my_projects','search_projects','read_public_project','search_makers','read_public_maker','search_community','read_discussion','read_project_feedback','read_my_project_analytics','read_my_drafts','read_draft_status','search_groups','read_group','search_ai_tools','read_ai_tool','search_articles','read_public_article','prepare_comment','prepare_reply','prepare_build_update','prepare_feedback_request']) assert.ok(list.tools.some(t => t.name === name), name);
  assert.ok(!list.tools.some(t => t.name.includes('confirm')));
  assert.ok(!list.tools.some(t=>t.name==='read_my_notifications'));
  assert.ok(!list.tools.some(t=>t.name==='attach_project_draft_repository_image'), 'manage only cannot access connected private repositories');
  const repoAuthorized = await app.get(AgentApiKeys).create(maker.user.id,{name:'MCP authorized repository fixture',allowDeployments:true});
  const repoClient = await makeClient(repoAuthorized.token);
  assert.ok((await repoClient.listTools()).tools.some(t=>t.name==='attach_project_draft_repository_image'));
  await assert.rejects(()=>makerClient.callTool({name:'attach_project_draft_repository_image',arguments:{draftId:'not-a-draft',repository:'example/private',branch:'main',path:'screen.jpg'}}), /not found/i);
  assert.ok((await peerClient.listTools()).tools.some(t=>t.name==='read_my_notifications'));
  async function call(client: Client, name: string, args: Record<string, unknown> = {}, error = false) {
    const result = await client.callTool({ name, arguments: args });
    assert.equal(Boolean(result.isError), error, JSON.stringify(result));
    const content = (result.content as {type:string;text?:string}[])[0];
    assert.equal(content.type, 'text');
    return JSON.parse(content.text!);
  }

  const image = (await sharp({create:{width:120,height:80,channels:3,background:'#334455'}}).jpeg().toBuffer()).toString('base64');
  const payload = {name:'Visible Fixture',tagline:'A searchable public project',description:'Only fictional content for MCP integration tests.',category:'dev',businessModel:'subscription',businessCategory:'developer-tools',stage:'building',tags:['fixture'],website:'https://example.test/',images:[{data:image,kind:'cover'}]};
  const created = await request('/projects','POST',payload,maker.cookie);
  assert.equal(created.status,201, await created.clone().text());
  const project = await created.json();
  const slug = project.slug;
  const another = await request('/projects','POST',{...payload,name:'Second Fixture'},peer.cookie);
  assert.equal(another.status,201);
  const otherProject = await another.json();
  await db.project.update({where:{slug:otherProject.slug}, data:{coOwners:{ connect:{id:maker.user.id} }}});
  await db.project.update({where:{slug},data:{demoVotes:5}});
  assert.equal((await call(peerClient,'list_my_projects')).items.length,1);
  assert.equal((await call(makerClient,'list_my_projects')).items.length,2);
  const ownedFirst = await call(makerClient,'list_my_projects',{limit:1});
  const ownedSecond = await call(makerClient,'list_my_projects',{limit:1,cursor:ownedFirst.nextCursor});
  assert.equal(ownedFirst.items.length,1); assert.equal(ownedSecond.items.length,1);
  assert.equal(ownedSecond.nextCursor,null);
  assert.deepEqual([ownedFirst.items[0].slug,ownedSecond.items[0].slug].sort(),[slug,otherProject.slug].sort());
  const ownListEntry = [ownedFirst.items[0],ownedSecond.items[0]].find(p=>p.slug===slug);
  assert.equal(ownListEntry.votes,0); assert.equal(ownListEntry.displayedVotes,5);
  const legacy=await call(makerClient,'read_my_projects'); assert.ok(Array.isArray(legacy),'legacy array remains compatible'); const legacyEntry=legacy.find((item:{slug:string})=>item.slug===slug); assert.equal(legacyEntry.votes,5); assert.equal(legacyEntry.realVotes,0); assert.equal(legacyEntry.displayedVotes,5);

  const search1 = await call(peerClient, 'search_projects', { query:'Fixture',limit:1 });
  assert.equal(search1.items.length,1); assert.ok(search1.nextCursor);
  const search2 = await call(peerClient, 'search_projects', { query:'Fixture',limit:1,cursor:search1.nextCursor });
  assert.equal(search2.items.length,1); assert.notEqual(search2.items[0].slug,search1.items[0].slug); assert.equal(search2.nextCursor,null);
  await call(peerClient,'search_projects',{cursor:'invalid'},true);
  const publicProject = await call(peerClient,'read_public_project',{slug});
  assert.equal(publicProject.name,payload.name);
  assert.equal(publicProject.images.length,1);
  assert.match(publicProject.images[0].url,/\/api\/projects\//);
  assert.equal(await db.event.count(),0,'MCP discovery never records views');
  const makers = await call(peerClient,'search_makers',{query:'member'});
  assert.equal(makers.items.length,2);
  const publicMaker = await call(peerClient,'read_public_maker',{handle:maker.user.handle});
  assert.ok(publicMaker.recentProjects.some((p:{slug:string})=>p.slug===slug));
  assert.ok(!('email' in publicMaker) && !('id' in publicMaker) && !('avatarData' in publicMaker));

  const group = await db.communityGroup.create({data:{ownerId:maker.user.id,slug:'fixture-group',name:'Fixture Group',description:'Public group for local testing',kind:'topic'}});
  await db.post.create({data:{makerId:maker.user.id,groupId:group.id,kind:'discussion',title:'Hidden group discussion',body:'Moderated fixture content.',hidden:true}});
  const groups=await call(peerClient,'search_groups',{query:'Fixture'});
  assert.equal(groups.items[0].slug,group.slug);
  assert.equal((await call(peerClient,'read_group',{slug:group.slug})).items.length,0);
  const toolFields={name:'Fixture Tool',tagline:'A public local fixture tool',description:'A fictional approved tool.',website:'https://example.test/tool',category:'coding',pricing:'free',searchText:'fixture tool coding'};
  await db.tool.create({data:{...toolFields,slug:'approved-fixture-tool',status:'approved'}});
  await db.tool.create({data:{...toolFields,slug:'pending-fixture-tool',status:'pending'}});
  const tools=await call(peerClient,'search_ai_tools',{query:'fixture'});
  assert.deepEqual(tools.items.map((item:{slug:string})=>item.slug),['approved-fixture-tool']);
  await call(peerClient,'read_ai_tool',{slug:'pending-fixture-tool'},true);
  const tool=await call(peerClient,'read_ai_tool',{slug:'approved-fixture-tool'});
  assert.ok(!('sourcePayload' in tool));
  assert.equal(await db.tool.count({where:{viewCount:{gt:0}}}),0);
  await db.article.createMany({data:[
    {authorId:maker.user.id,slug:'public-fixture',title:'Public Fixture Article',summary:'A public summary',body:'Public body',kind:'story',published:true},
    {authorId:maker.user.id,slug:'premium-fixture',title:'Premium Fixture Article',summary:'A public summary',body:'Premium private body',kind:'story',published:true,premium:true},
    {authorId:maker.user.id,slug:'draft-fixture',title:'Unpublished Fixture Article',summary:'A draft summary',body:'Unpublished draft body',kind:'story',published:false},
  ]});
  const articles=await call(peerClient,'search_articles',{query:'Fixture'});
  assert.equal(articles.items.length,2);
  const premium=await call(peerClient,'read_public_article',{slug:'premium-fixture'});
  assert.equal(premium.locked,true); assert.ok(!('body' in premium));
  assert.equal((await call(peerClient,'read_public_article',{slug:'public-fixture'})).body,'Public body');
  await call(peerClient,'read_public_article',{slug:'draft-fixture'},true);

  const dbProject = await db.project.findUniqueOrThrow({where:{slug}});
  await db.event.createMany({data:[{projectId:dbProject.id,kind:'view',day:tehranDay(),viewerHash:'fictional-a'},{projectId:dbProject.id,kind:'click',day:tehranDay(),viewerHash:'fictional-b'}]});
  await db.vote.create({data:{projectId:dbProject.id,userId:peer.user.id}});
  await call(peerClient,'read_my_project_analytics',{slug},true);
  const analytics = await call(makerClient,'read_my_project_analytics',{slug,days:7});
  assert.equal(analytics.items[0].views,1); assert.equal(analytics.items[0].clicks,1); assert.equal(analytics.items[0].votes,1);
  assert.equal(analytics.items[0].series.length,7); assert.ok(!JSON.stringify(analytics).includes('viewerHash'));

  const hidden = await db.post.create({data:{makerId:maker.user.id,projectId:dbProject.id,kind:'discussion',title:'Hidden Fixture',body:'Moderated hidden discussion.',hidden:true}});
  const draft = await call(peerClient,'prepare_comment',{requestKey:'member-comment-1',data:{projectSlug:slug,title:'Useful feedback',body:'A clear and genuine local fixture comment.'}});
  assert.equal(draft.status,'pending');
  const read = await call(peerClient,'read_draft_status',{draftId:draft.id});
  assert.equal(read.status,'pending');
  await call(makerClient,'read_draft_status',{draftId:draft.id},true);
  assert.ok(!('payload' in read));
  assert.equal(await db.post.count({where:{hidden:false}}),0);
  assert.equal(await db.notification.count({where:{kind:'project_feedback'}}),0,'A pending reviewed comment emits no notice');
  const repeat = await call(peerClient,'prepare_comment',{requestKey:'member-comment-1',data:{projectSlug:slug,title:'Useful feedback',body:'A clear and genuine local fixture comment.'}});
  assert.equal(repeat.id,draft.id);
  await call(peerClient,'prepare_comment',{requestKey:'member-comment-1',data:{projectSlug:slug,title:'Changed feedback',body:'Not the same content.'}},true);
  assert.equal((await request('/agent/drafts/'+draft.id+'/confirm','POST',{revision:1},maker.cookie)).status,404);
  assert.equal((await request('/agent/drafts/'+draft.id+'/confirm','POST',{revision:1},undefined,peer.token)).status,401);
  const confirm = await request('/agent/drafts/'+draft.id+'/confirm','POST',{revision:1},peer.cookie);
  assert.equal(confirm.status,201, await confirm.clone().text());
  const {postId} = await confirm.json();
  const done = await call(peerClient,'read_draft_status',{draftId:draft.id});
  assert.equal(done.status,'published'); assert.match(done.resultUrl,/\/community\/posts\//);
  assert.equal((await request('/agent/drafts/'+draft.id+'/confirm','POST',{revision:1},peer.cookie)).status,201);
  assert.equal(await db.post.count({where:{hidden:false}}),1);
  const ownerNotice = await db.notification.findMany({where:{kind:'project_feedback',eventKey:'post:'+postId}});
  assert.equal(ownerNotice.length,1,'Repeated confirmation cannot duplicate the owner notice');
  assert.equal(ownerNotice[0].userId,maker.user.id);

  const feedback = await call(makerClient,'read_project_feedback',{projectSlug:slug});
  assert.deepEqual(feedback.items.map((p:{id:string})=>p.id),[postId]);
  const community = await call(makerClient,'search_community',{query:'Fixture'});
  assert.ok(!community.items.some((p:{id:string})=>p.id===hidden.id));
  await call(makerClient,'read_discussion',{postId:hidden.id},true);
  await call(makerClient,'prepare_reply',{requestKey:'hidden-reply-1',data:{postId:hidden.id,body:'Cannot reply to a hidden post.'}},true);
  await call(peerClient,'prepare_build_update',{requestKey:'unauthorized-update-1',data:{projectSlug:slug,title:'Unauthorized update',body:'This member does not own the project.'}},true);

  const replyDraft = await call(makerClient,'prepare_reply',{requestKey:'member-reply-1',data:{postId,body:'Thank you for your feedback!'}});
  assert.equal(await db.reply.count(),0);
  const replyReview = await request('/agent/drafts/'+replyDraft.id,'GET',undefined,maker.cookie);
  assert.equal(replyReview.status,200);
  const reviewedPayload = (await replyReview.json()).payload;
  assert.deepEqual(reviewedPayload.replyTarget,{
    discussionTitle:'Useful feedback',
    discussionAuthor:'member-peer (@member-peer)',
    replyingTo:'member-peer (@member-peer)',
    discussionUrl:'http://localhost:3000/community/posts/'+postId+'#replies',
  });
  assert.ok(!JSON.stringify(reviewedPayload.replyTarget).includes('A clear and genuine'));
  const repeatedReply = await call(makerClient,'prepare_reply',{requestKey:'member-reply-1',data:{postId,body:'Thank you for your feedback!'}});
  assert.equal(repeatedReply.id,replyDraft.id);
  const changedTarget = await request('/agent/drafts/'+replyDraft.id,'PATCH',{revision:1,payload:{...reviewedPayload,postId:hidden.id}},maker.cookie);
  assert.equal(changedTarget.status,409);
  const editedReply = await request('/agent/drafts/'+replyDraft.id,'PATCH',{revision:1,payload:{...reviewedPayload,body:'Thank you for your feedback!',replyTarget:{discussionTitle:'Fake title',discussionUrl:'https://example.test/'}}},maker.cookie);
  assert.equal(editedReply.status,200,await editedReply.clone().text());
  assert.deepEqual((await editedReply.json()).payload.replyTarget, reviewedPayload.replyTarget);
  assert.equal((await request('/agent/drafts/'+replyDraft.id+'/confirm','POST',{revision:1},maker.cookie)).status,409);
  const replyResponse = await request('/agent/drafts/'+replyDraft.id+'/confirm','POST',{revision:2},maker.cookie);
  assert.equal(replyResponse.status,201, await replyResponse.clone().text());
  const replyResult=await call(makerClient,'read_draft_status',{draftId:replyDraft.id});
  assert.match(replyResult.resultUrl,/\/community\/posts\/[^/]+#replies$/);
  const thread = await call(peerClient,'read_discussion',{postId});
  assert.equal(thread.items.length,1); assert.equal(thread.items[0].body,'Thank you for your feedback!');
  const parentId = thread.items[0].id;
  const nestedDraft = await call(peerClient,'prepare_reply',{requestKey:'nested-member-reply',data:{postId,parentId,body:'A nested reply under the maker response.'}});
  const nestedPayload=(await (await request('/agent/drafts/'+nestedDraft.id,'GET',undefined,peer.cookie)).json()).payload;
  assert.equal(nestedPayload.replyTarget.discussionAuthor,'member-peer (@member-peer)');
  assert.equal(nestedPayload.replyTarget.replyingTo,'member-maker (@member-maker)');
  assert.equal((await request('/agent/drafts/'+nestedDraft.id,'PATCH',{revision:1,payload:{...nestedPayload,parentId:null}},peer.cookie)).status,409);
  await db.post.update({where:{id:postId},data:{title:'Changed title after review'}});
  assert.equal((await request('/agent/drafts/'+nestedDraft.id+'/confirm','POST',{revision:1},peer.cookie)).status,409);
  const refreshed = await request('/agent/drafts/'+nestedDraft.id,'PATCH',{revision:1,payload:nestedPayload},peer.cookie);
  assert.equal(refreshed.status,200);
  assert.equal((await refreshed.json()).payload.replyTarget.discussionTitle,'Changed title after review');
  await db.post.update({where:{id:postId},data:{hidden:true}});
  assert.equal((await request('/agent/drafts/'+nestedDraft.id+'/confirm','POST',{revision:2},peer.cookie)).status,404);
  assert.equal((await request('/agent/drafts/'+nestedDraft.id,'PATCH',{revision:2,payload:nestedPayload},peer.cookie)).status,404);
  assert.equal(await db.reply.count(),1);
  await db.post.update({where:{id:postId},data:{hidden:false}});
  assert.equal((await request('/agent/drafts/'+nestedDraft.id+'/confirm','POST',{revision:2},peer.cookie)).status,201);
  assert.equal(await db.reply.count(),2);
  const vanished = await call(peerClient,'prepare_reply',{requestKey:'vanished-parent-reply',data:{postId,parentId,body:'This reply should not publish.'}});
  await db.reply.delete({where:{id:parentId}});
  const deniedParent=await request('/agent/drafts/'+vanished.id+'/confirm','POST',{revision:1},peer.cookie);
  assert.equal(deniedParent.status,400);
  const notifications = await call(peerClient,'read_my_notifications');
  assert.ok(notifications.items.some((n:{text:string})=>n.text.includes('replied')));
  assert.equal((await request('/hub/notification-settings','PATCH',{locale:'fa'},peer.cookie)).status,200);
  const localizedInbox = await call(peerClient,'read_my_notifications');
  const localizedReply = localizedInbox.items.find((n:{kind:string})=>n.kind==='discussion_reply');
  assert.equal(localizedReply.locale,'fa');
  assert.match(localizedReply.text,/پاسخ داد/);
  const webInbox = await (await request('/hub/notifications?locale=ru','GET',undefined,peer.cookie)).json();
  assert.equal(webInbox.find((n:{id:string})=>n.id===localizedReply.id).text,localizedReply.text);
  assert.equal((await db.notification.findUniqueOrThrow({where:{id:localizedReply.id}})).read,false,'MCP and web reads never mark a notification read');

  await db.notification.create({data:{userId:maker.user.id,text:'Private maker notice',href:'/dashboard'}});
  const anotherInbox=await call(peerClient,'read_my_notifications');
  assert.ok(!anotherInbox.items.some((n:{text:string})=>n.text==='Private maker notice'));
  const updateDraft = await call(makerClient,'prepare_build_update',{requestKey:'member-update-1',data:{projectSlug:slug,title:'Build progress',body:'A verified test build progress update.'}});
  assert.equal((await request('/agent/drafts/'+updateDraft.id+'/confirm','POST',{revision:1},maker.cookie)).status,201);
  const feedbackDraft = await call(makerClient,'prepare_feedback_request',{requestKey:'member-request-1',data:{projectSlug:slug,title:'Please review',body:'Feedback on the fictional project is welcome.'}});
  assert.equal((await request('/agent/drafts/'+feedbackDraft.id+'/confirm','POST',{revision:1},maker.cookie)).status,201);
  assert.equal(await db.post.count({where:{projectId:dbProject.id,hidden:false,kind:'update'}}),1);
  assert.equal(await db.post.count({where:{projectId:dbProject.id,hidden:false,topic:'feedback'}}),1);

  // Partial edits preserve unmentioned project fields; metadata is protected in browser edits.
  const patch = await call(makerClient,'prepare_project_update',{requestKey:'member-patch-1',data:{slug,project:{tagline:'A revised, reviewed tagline',language:'en',translations:{fa:{tagline:'معرفی کوتاه بازبینی‌شده',description:'توضیح کامل پروژهٔ خیالی به فارسی.'},ru:{tagline:'Проверенное краткое описание',description:'Полное описание вымышленного проекта.'}}}}});
  const edited = await request('/agent/drafts/'+patch.id,'PATCH',{revision:1,payload:{slug,project:{tagline:'A different, reviewed tagline'},_baseProjectUpdatedAt:'2020-01-01T00:00:00.000Z'}},maker.cookie);
  assert.equal(edited.status,200,await edited.clone().text());
  const confirmedPatch = await request('/agent/drafts/'+patch.id+'/confirm','POST',{revision:2},maker.cookie);
  assert.equal(confirmedPatch.status,201,await confirmedPatch.clone().text());
  const patched = await db.project.findUniqueOrThrow({where:{slug}});
  assert.equal(patched.tagline,'A different, reviewed tagline');
  assert.equal(patched.businessModel,payload.businessModel); assert.equal(patched.category,payload.category); assert.equal(patched.website,payload.website);
  assert.equal(patched.name,payload.name);
  const stale = await call(makerClient,'prepare_project_update',{requestKey:'stale-member-patch',data:{slug,project:{tagline:'A stale change which must be rejected',language:'en',translations:{fa:{tagline:'معرفی کوتاه بازبینی‌شده',description:'توضیح کامل پروژهٔ خیالی به فارسی.'},ru:{tagline:'Проверенное краткое описание',description:'Полное описание вымышленного проекта.'}}}}});
  await db.project.update({where:{slug},data:{name:'Concurrent human edit', updatedAt:new Date(patched.updatedAt.getTime()+1000)}});
  const denied = await request('/agent/drafts/'+stale.id+'/confirm','POST',{revision:1},maker.cookie);
  assert.equal(denied.status,409,await denied.clone().text());
  const current = await db.project.findUniqueOrThrow({where:{slug}});
  assert.equal(current.name,'Concurrent human edit'); assert.equal(current.tagline,patched.tagline);
});
