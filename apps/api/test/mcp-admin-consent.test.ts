import 'reflect-metadata';
import assert from 'node:assert/strict';
import {randomBytes, createHash} from 'node:crypto';
import {test} from 'node:test';
import {Client, StreamableHTTPClientTransport} from '@modelcontextprotocol/client';
import {startTestApp} from './test-app';
import {Database} from '../src/database';
import {registerAccount, verificationMailbox} from './auth-helpers';

test('OAuth requires distinct administrator consent and checks live roles and revocation',{timeout:120_000},async t=>{
 const {app,base}=await startTestApp(t),db=app.get(Database),mailbox=verificationMailbox(t);
 const jar=new Map<string,string>();
 async function request(path:string,method='GET',body?:unknown,headers:Record<string,string>={}){
  const parsed=new URL(path,'http://localhost:3000'), form=body instanceof URLSearchParams;
  const r=await fetch(base+parsed.pathname.replace(/^\/api\//,'/')+parsed.search,{method,redirect:'manual',headers:{Host:'localhost:3000',Cookie:[...jar.values()].join('; '),...(body===undefined?{}:{'Content-Type':form?'application/x-www-form-urlencoded':'application/json'}),...headers},body:body===undefined?undefined:form?body.toString():JSON.stringify(body)});
  for(const cookie of r.headers.getSetCookie()){const pair=cookie.split(';')[0];jar.set(pair.split('=')[0],pair);}
  return r;
 }
 const cookie=await registerAccount(mailbox,(path,body)=>request(path,'POST',body,{Cookie:''}),{handle:'admin-grant',email:'admin-grant@example.test',name:'Admin fixture',password:'test-password-123'});
 const user=await db.user.findUniqueOrThrow({where:{handle:'admin-grant'}}),role=await db.role.findUniqueOrThrow({where:{key:'super_admin'}});
 await db.userRole.create({data:{userId:user.id,roleId:role.id,assignedById:user.id}});
 async function authorize(requestAdmin:boolean,approveAdmin:boolean,existingClientId?:string){
  let client={client_id:existingClientId??''};
  if(!existingClientId){
  jar.clear();jar.set('vhouse_session',cookie);
  const registration=await request('/oauth/reg','POST',{client_name:'Test OAuth client',redirect_uris:['http://localhost:9876/callback'],response_types:['code'],grant_types:['authorization_code','refresh_token'],token_endpoint_auth_method:'none'});
  assert.equal(registration.status,201);client=await registration.json();
  }
  const verifier=randomBytes(48).toString('base64url'),challenge=createHash('sha256').update(verifier).digest('base64url');
  const params=new URLSearchParams({client_id:client.client_id,redirect_uri:'http://localhost:9876/callback',response_type:'code',scope:'vhouse:manage offline_access'+(requestAdmin?' vhouse:admin':''),state:'admin-test',code_challenge:challenge,code_challenge_method:'S256',resource:'http://localhost:3000/api/mcp'});
  if(existingClientId)params.set('prompt','consent');
  let url='/oauth/auth?'+params,code='',sawConsent=false;
  for(let i=0;i<12;i++){
   const r=await request(url),location=r.headers.get('location');
   if(location?.startsWith('http://localhost:9876/callback')){code=new URL(location).searchParams.get('code')??'';break;}
   if(location){url=location;continue;}
   const html=await r.text();assert.equal(r.status,200,html);
   if(html.includes('name="permissions"')){
    sawConsent=true;
    if(requestAdmin) {assert.match(html,/name="permissions" value="vhouse:admin"\s*>/);assert.doesNotMatch(html,/value="vhouse:admin"\s+checked/);}
    else assert.doesNotMatch(html,/name="permissions" value="vhouse:admin"/);
   }
   const selection=new URLSearchParams([['decision','allow'],['permissions','vhouse:manage'],['permissions','offline_access']]);
   if(approveAdmin) selection.append('permissions','vhouse:admin');
   const decision=await request(url,'POST',selection,{Origin:'http://localhost:3000'});
   assert.equal(decision.status,200);
   const target=(await decision.text()).match(/http-equiv="refresh" content="0; url=([^"]+)"/)?.[1];
   assert.ok(target);url=target.replaceAll('&amp;','&');
  }
  assert.ok(code&&sawConsent);
  const tokens=await request('/oauth/token','POST',new URLSearchParams({client_id:client.client_id,grant_type:'authorization_code',code,redirect_uri:'http://localhost:9876/callback',code_verifier:verifier,resource:'http://localhost:3000/api/mcp'}));
  assert.equal(tokens.status,200);return {...await tokens.json(),client_id:client.client_id};
 }
 async function connect(token:string){const client=new Client({name:'admin-consent-test',version:'1'});await client.connect(new StreamableHTTPClientTransport(new URL(base+'/mcp'),{requestInit:{headers:{Authorization:'Bearer '+token}}}));t.after(()=>client.close());return client;}
 const hasAdmin=async(client:Client)=>(await client.listTools()).tools.some(x=>x.name.startsWith('admin_'));
 const implicit=await authorize(false,true); // forged consent field but not requested
 assert.equal(await hasAdmin(await connect(implicit.access_token)),false);
 const declined=await authorize(true,false);assert.equal(await hasAdmin(await connect(declined.access_token)),false);
 const initiallyAccepted=await authorize(true,true),stale=await connect(initiallyAccepted.access_token);assert.equal(await hasAdmin(stale),true);
 const narrowed=await authorize(true,false,initiallyAccepted.client_id);assert.equal(await hasAdmin(await connect(narrowed.access_token)),false);
 assert.equal(await hasAdmin(stale),false,'Previously issued token must respect the narrowed grant');
 const accepted=await authorize(true,true),elevated=await connect(accepted.access_token);assert.equal(await hasAdmin(elevated),true);
 const connectionsResponse=await request('/agent/connections');assert.equal(connectionsResponse.headers.get('cache-control'),'no-store');
 const connections=await connectionsResponse.json();
 const grant=connections.find((c:{scopes:string[]})=>c.scopes.includes('vhouse:admin'));assert.ok(grant);
 assert.equal(connections.filter((c:{scopes:string[]})=>c.scopes.includes('vhouse:admin')).length,1);
 await db.userRole.deleteMany({where:{userId:user.id,roleId:role.id}});
 assert.equal(await hasAdmin(elevated),false);
 await assert.rejects(()=>elevated.callTool({name:'admin_get_overview',arguments:{}}));
 assert.equal((await request('/agent/connections/'+grant.id,'DELETE')).status,200);
 const revoked=await request('/mcp','POST',{jsonrpc:'2.0',id:1,method:'tools/list',params:{}},{Authorization:'Bearer '+accepted.access_token,Accept:'application/json, text/event-stream'});
 assert.equal(revoked.status,401);
 const refresh=await request('/oauth/token','POST',new URLSearchParams({client_id:accepted.client_id,grant_type:'refresh_token',refresh_token:accepted.refresh_token,resource:'http://localhost:3000/api/mcp'}));
 assert.equal(refresh.status,400);
 const unrelated=await connect(implicit.access_token);assert.ok((await unrelated.listTools()).tools.some(tool=>tool.name==='prepare_project'));
});
