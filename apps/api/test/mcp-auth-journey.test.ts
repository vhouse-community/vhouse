import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash, randomBytes } from 'node:crypto';
import { startTestApp } from './test-app';
import { verificationMailbox, registerAccount } from './auth-helpers';
import { Database } from '../src/database';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';

test('AI-first logged-out browser sign-in and cancellation keep the original MCP request', {timeout:120000}, async t=>{
  process.env.NODE_ENV='test';
  const oldEnv=Object.fromEntries(['GITHUB_CLIENT_ID','GITHUB_CLIENT_SECRET','GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET'].map(k=>[k,process.env[k]]));
  Object.assign(process.env,{GITHUB_CLIENT_ID:'local-github-client',GITHUB_CLIENT_SECRET:'local-github-secret',GOOGLE_CLIENT_ID:'local-google-client',GOOGLE_CLIENT_SECRET:'local-google-secret'});
  t.after(()=>{for(const [k,v] of Object.entries(oldEnv)) if(v===undefined) delete process.env[k];else process.env[k]=v;});
  const {app,base}=await startTestApp(t);
  const jar=new Map<string,string>();
  async function request(path:string,method='GET',body?:unknown,headers:Record<string,string>={}) {
    const url=new URL(path,'http://localhost:3000');
    const form=body instanceof URLSearchParams;
    const r=await fetch(base+url.pathname.replace(/^\/api\//,'/')+url.search,{method,redirect:'manual',headers:{Host:'localhost:3000',Cookie:[...jar.values()].join('; '),'Accept-Language':'ru-RU,ru;q=0.9',...(body===undefined?{}:{'Content-Type':form?'application/x-www-form-urlencoded':'application/json'}),...headers},body:body===undefined?undefined:form?body.toString():JSON.stringify(body)});
    for(const cookie of r.headers.getSetCookie()){const pair=cookie.split(';')[0];jar.set(pair.split('=')[0],pair);}
    return r;
  }
  const reg=await request('/oauth/reg','POST',{client_name:'MCP fixture',redirect_uris:['http://localhost:9876/callback'],response_types:['code'],grant_types:['authorization_code','refresh_token'],token_endpoint_auth_method:'none'});
  assert.equal(reg.status,201); const client=await reg.json();
  const verifier=randomBytes(48).toString('base64url'),challenge=createHash('sha256').update(verifier).digest('base64url');
  const params=new URLSearchParams({client_id:client.client_id,redirect_uri:'http://localhost:9876/callback',response_type:'code',scope:'vhouse:manage vhouse:deploy vhouse:inbox offline_access',state:'journey-state',code_challenge:challenge,code_challenge_method:'S256',resource:'http://localhost:3000/api/mcp'});
  const started=await request('/oauth/auth?'+params); assert.equal(started.status,303);
  const interaction=started.headers.get('location')!;
  const loggedOut=await request(interaction); assert.equal(loggedOut.status,302);
  const login=new URL(loggedOut.headers.get('location')!,'http://localhost:3000');
  assert.equal(login.pathname,'/ru/login'); assert.equal(login.searchParams.get('mcpLang'),'ru');
  const next=login.searchParams.get('next')!; assert.equal(next,new URL(interaction).pathname);
  const preferredFa=await request(interaction,'GET',undefined,{Cookie:[...jar.values(),'vhouse-active-locale=fa','vhouse-locale=en'].join('; ')});
  const preferredLogin=new URL(preferredFa.headers.get('location')!,'http://localhost:3000');assert.equal(preferredLogin.pathname,'/fa/login');assert.equal(preferredLogin.searchParams.get('mcpLang'),'fa');
  const providers=await request('/auth/providers'); assert.deepEqual(await providers.json(),{google:true,github:true});
  for (const provider of ['github','google']) {
    const choose=await request('/auth/oauth/'+provider+'?'+new URLSearchParams({next,mcpLang:'ru'}));
    assert.equal(choose.status,302);
    const social=new URL(choose.headers.get('location')!);
    assert.equal(social.hostname,provider==='github'?'github.com':'accounts.google.com');
    assert.equal(social.searchParams.get('code_challenge_method'),'S256');
    assert.ok(social.searchParams.get('state'));
    assert.equal(social.searchParams.get('scope'),provider==='github'?'read:user user:email':'openid email profile');
    const cancel=await request('/auth/oauth/'+provider+'/callback?'+new URLSearchParams({state:social.searchParams.get('state')!,error:'access_denied'}));
    const retry=new URL(cancel.headers.get('location')!);
    assert.equal(retry.searchParams.get('next'),next); assert.equal(retry.searchParams.get('mcpLang'),'ru'); assert.equal(retry.searchParams.get('oauthError'),'provider_cancelled');
  }
  // First-time verified email account is created while the original MCP interaction waits.
  const mailbox=verificationMailbox(t);
  await registerAccount(mailbox,(path,body)=>request(path,'POST',body),{name:'Fixture maker',handle:'mcp-journey',email:'mcp-journey@example.test',password:'fixture-password-2026'});
  assert.equal(await app.get(Database).user.count(),1);
  let url=interaction,callback='';
  for(let i=0;i<12;i++){
    const r=await request(url);const location=r.headers.get('location');
    if(location?.startsWith('http://localhost:9876/callback')){callback=location;break;}
    if(location){url=location;continue;}
    const html=await r.text();assert.equal(r.status,200);assert.match(html,/lang="ru" dir="ltr"/);assert.match(html,/Fixture maker/);
    if(/name="permissions"/.test(html)){
      assert.doesNotMatch(html,/value="vhouse:(?:deploy|inbox)" checked/);
      assert.match(html,/value="vhouse:manage" checked/);
    }
    const post=await request(url,'POST',new URLSearchParams([['decision','allow'],['permissions','vhouse:manage'],['permissions','offline_access']]),{Origin:'http://localhost:3000'});
    assert.equal(post.status,200);const nav=(await post.text()).match(/http-equiv="refresh" content="0; url=([^"]+)"/)?.[1];assert.ok(nav);url=nav.replaceAll('&amp;','&');
  }
  const cb=new URL(callback);assert.equal(cb.searchParams.get('state'),'journey-state');assert.ok(cb.searchParams.get('code'));
  const tokens=await request('/oauth/token','POST',new URLSearchParams({client_id:client.client_id,grant_type:'authorization_code',code:cb.searchParams.get('code')!,redirect_uri:'http://localhost:9876/callback',code_verifier:verifier,resource:'http://localhost:3000/api/mcp'}));assert.equal(tokens.status,200);const token=await tokens.json();
  const mcp=new Client({name:'journey fixture',version:'1'});await mcp.connect(new StreamableHTTPClientTransport(new URL(base+'/mcp'),{requestInit:{headers:{Authorization:'Bearer '+token.access_token}}}));t.after(()=>mcp.close());
  const tools=(await mcp.listTools()).tools.map(tool=>tool.name);assert.ok(tools.includes('read_my_projects'));assert.ok(!tools.includes('read_my_notifications'));assert.ok(!tools.includes('prepare_deployment'));
  const projects=await mcp.callTool({name:'read_my_projects',arguments:{}});assert.deepEqual(JSON.parse((projects.content as {text:string}[])[0].text),[]);
  // Explicit denial returns OAuth error and original state; the token exchange cannot begin.
  params.set('state','deny-state');const again=await request('/oauth/auth?'+params);let denyUrl=again.headers.get('location')!;
  const denialPage=await request(denyUrl);assert.equal(denialPage.status,200);
  const deny=await request(denyUrl,'POST',new URLSearchParams({decision:'deny'}),{Origin:'http://localhost:3000'});assert.equal(deny.status,200);
  const denyNav=(await deny.text()).match(/http-equiv="refresh" content="0; url=([^"]+)"/)?.[1];assert.ok(denyNav);
  const denied=await request(denyNav.replaceAll('&amp;','&'));const deniedCb=new URL(denied.headers.get('location')!);assert.equal(deniedCb.searchParams.get('error'),'access_denied');assert.equal(deniedCb.searchParams.get('state'),'deny-state');assert.equal(deniedCb.searchParams.get('code'),null);
  // First-time GitHub sign-in uses the real callback/account creation route with a mocked provider API, not a live account.
  jar.clear(); params.set('state','github-first-time');
  const newRequest=await request('/oauth/auth?'+params); const newInteraction=newRequest.headers.get('location')!;
  const socialStart=await request('/auth/oauth/github?'+new URLSearchParams({next:new URL(newInteraction).pathname,mcpLang:'ru'}));
  const socialAuth=new URL(socialStart.headers.get('location')!);
  const networkFetch=globalThis.fetch;
  globalThis.fetch=async(input,init)=>{
    const url=typeof input==='string'?input:input instanceof URL?input.href:input.url;
    if(url==='https://github.com/login/oauth/access_token'){
      const body=new URLSearchParams(String(init?.body));assert.equal(body.get('code'),'test-provider-code');
      assert.ok(body.get('code_verifier'));return Response.json({access_token:'fixture-provider-token'});
    }
    if(url==='https://api.github.com/user')return Response.json({id:123456,login:'github-fixture-maker',name:'GitHub fixture maker'});
    if(url==='https://api.github.com/user/emails?per_page=100')return Response.json([{email:'github-fixture@example.test',verified:true,primary:true}]);
    return networkFetch(input,init);
  };
  try {
    const completed=await request('/auth/oauth/github/callback?'+new URLSearchParams({state:socialAuth.searchParams.get('state')!,code:'test-provider-code'}));
    assert.equal(completed.status,302);assert.equal(new URL(completed.headers.get('location')!).pathname,new URL(newInteraction).pathname);
    const linked=await app.get(Database).authIdentity.findUnique({where:{provider_providerUserId:{provider:'github',providerUserId:'123456'}},include:{user:true}});
    assert.equal(linked?.user.email,'github-fixture@example.test');assert.ok(linked.user.emailVerifiedAt);
    const confirmPage=await request(newInteraction);assert.equal(confirmPage.status,200);assert.match(await confirmPage.text(),/GitHub fixture maker/);
  } finally {globalThis.fetch=networkFetch;}

});
