import 'reflect-metadata';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { startTestApp } from './test-app';
import { Database } from '../src/database';
import { AgentApiKeys } from '../src/agent-api-keys';
import { ADMIN_MCP_TOOL_CATALOG } from '../src/admin-mcp-tools';
import { registerAccount, verificationMailbox } from './auth-helpers';

const skillDir = resolve(__dirname, '../../../skills/vhouse');
const manifest = JSON.parse(readFileSync(resolve(skillDir, 'manifest.json'), 'utf8'));
const rolePermissions = new Map(ADMIN_MCP_TOOL_CATALOG.map(tool => [tool.name, tool.permission]));
const inboxNames = new Set(['read_my_notifications','prepare_mark_notification_read']);
const both = new Set(['attach_project_draft_repository_image','publish_deployment_project']);
const deploymentNames = new Set(['prepare_deployment','attach_project_draft_repository_image','publish_deployment_project','start_deployment_request','answer_deployment_request','read_deployment_requests','claim_deployment_request','update_deployment_request','record_worker_preview','verify_worker_deployment','deploy_requested_application','read_deployment_status','read_deployment_repositories','inspect_deployment_repository','read_deployment_destinations','configure_deployment_service','read_deployment_logs']);

type ListedTool = Awaited<ReturnType<Client['listTools']>>['tools'][number];

function group(tool: ListedTool) {
  return tool.name.startsWith('admin_') ? 'admin' : deploymentNames.has(tool.name) ? 'deployment' : 'member';
}
function scope(tool: ListedTool) {
  if (group(tool)==='admin') return 'vhouse:manage + current RBAC: ' + (rolePermissions.get(tool.name) ?? 'discover permission');
  if (both.has(tool.name)) return 'vhouse:manage + vhouse:deploy';
  if (group(tool)==='deployment') return 'vhouse:deploy';
  if (inboxNames.has(tool.name)) return 'vhouse:manage + vhouse:inbox';
  return 'vhouse:manage';
}
function render(kind: string, all: ListedTool[]) {
  const tools = all.filter(tool=>group(tool)===kind).sort((a,b)=>a.name.localeCompare(b.name,'en'));
  const lines = [
    '# V-House MCP '+kind+' tool reference',
    '',
    'Generated from the actual MCP SDK tools/list response of an isolated, fully authorized fictional member and super-admin. Skill '+manifest.version+'; MCP '+manifest.requires.mcpServer+'. '+tools.length+' tools in this section.',
    'Live discovery is authoritative: a tool in this reference is not proof of the current connection’s permission. No tool calls are authorized by reading this file. Schema JSON is the exact advertised input contract, not a request to execute.',
    '',
    ...(kind==='admin'?['Admin mutations may take effect immediately; only use for explicitly requested administrative work, current role and appropriate approval. Never use admin to bypass a member draft.','']:[]),
    ...(kind==='deployment'?['Hosting tools require explicit deployment intent. Some claimed-request tools publish or deploy directly under that request; do not treat a listing or skill install as authority to deploy.','']:[]),
    ...(kind==='member'?['Member public and social changes use browser-reviewed drafts. read_my_notifications and prepare_mark_notification_read require both management and optional inbox scopes. Reading never marks an item read; acknowledgement requires explicit user intent and browser approval of one notification. read_project_signals includeInbox=true also requires the distinct inbox grant and opt-in; public signals do not.','']:[]),
  ];
  for (const tool of tools) {
    lines.push('## `'+tool.name+'`','',
      '- **Scope:** '+scope(tool),
      '- **Annotations:** '+JSON.stringify(tool.annotations??{}),'',
      tool.description??'', '',
      '```json',JSON.stringify(tool.inputSchema),'```','');
  }
  return lines.join('\n').trimEnd()+'\n';
}

test('published skill catalog is exactly the versioned live SDK surface, including every RBAC tool', {timeout:120_000}, async t=>{
  process.env.NODE_ENV='test';
  delete process.env.COMMUNITY_ADMIN_HANDLES;
  const {app,base}=await startTestApp(t);
  const db=app.get(Database);
  const mailbox=verificationMailbox(t);
  const request=(path:string,body:unknown)=>fetch(base+path,{method:'POST',headers:{Host:'localhost:3000','Content-Type':'application/json'},body:JSON.stringify(body)});
  async function member(handle:string) {
    await registerAccount(mailbox,request,{handle,name:handle,email:handle+'@example.test',password:'test-password-123'});
    return db.user.findUniqueOrThrow({where:{handle}});
  }
  const ordinary=await member('catalog-maker'), root=await member('catalog-root');
  const role=await db.role.findUniqueOrThrow({where:{key:'super_admin'}});
  await db.userRole.create({data:{userId:root.id,roleId:role.id,assignedById:root.id}});
  async function connect(userId:string,full:boolean) {
    const key=await app.get(AgentApiKeys).create(userId,{name:'skill catalog fixture',allowDeployments:full,allowInbox:full});
    const client=new Client({name:'skill-catalog',version:'1'});
    await client.connect(new StreamableHTTPClientTransport(new URL(base+'/mcp'),{requestInit:{headers:{Authorization:'Bearer '+key.token}}}));
    t.after(()=>client.close());
    return client;
  }
  const limited=await connect(ordinary.id,false), full=await connect(root.id,true);
  async function list(client:Client) {
    const all:ListedTool[]=[];
    let cursor:string|undefined;
    do {
      const result=await client.listTools(cursor?{cursor}:{});
      all.push(...result.tools);
      cursor=result.nextCursor;
    } while(cursor);
    return all;
  }
  const tools=await list(full), limitedTools=await list(limited);
  const names=new Set(tools.map(t=>t.name));
  assert.equal(names.size,tools.length);
  assert.deepEqual(tools.filter(t=>t.name.startsWith('admin_')).map(t=>t.name).sort(),[...rolePermissions.keys()].sort());
  assert.deepEqual(tools.filter(t=>group(t)==='deployment').map(t=>t.name).sort(),[...deploymentNames].sort());
  assert.ok(limitedTools.every(tool=>group(tool)==='member'&&!inboxNames.has(tool.name)));
  assert.ok(limitedTools.length>25);
  assert.deepEqual(limitedTools.map(t=>t.name).sort(),tools.filter(t=>group(t)==='member'&&!inboxNames.has(t.name)).map(t=>t.name).sort(),'Do not misclassify a deployment-only tool as a member tool.');
  const manifestResult=await full.callTool({name:'get_vhouse_agent_manifest',arguments:{}});
  const server=JSON.parse((manifestResult.content as {text:string}[])[0].text);
  assert.equal(server.serverVersion,manifest.requires.mcpServer);
  assert.equal(server.skill.version,manifest.version);
  assert.deepEqual(server.skill.bundle,manifest.bundle);
  assert.equal(server.skill.sourceUrl,manifest.source);
  for(const kind of ['member','deployment','admin']) {
    const path=resolve(skillDir,'references/tools-'+kind+'.md');
    const generated=render(kind,tools);
    if(process.env.VHOUSE_REFRESH_SKILL_CATALOG==='1') writeFileSync(path,generated);
    assert.equal(readFileSync(path,'utf8'),generated,'Refresh the catalog from the isolated test SDK when tool definitions change.');
  }
  if(process.env.VHOUSE_REFRESH_SKILL_CATALOG!=='1') {
    const hash=(path:string)=>createHash('sha256').update(readFileSync(resolve(skillDir,path))).digest('hex');
    assert.equal(server.skill.manifestSha256,hash('manifest.json'),'Server must pin the exact published skill manifest.');
    for(const path of manifest.bundle) {
      assert.ok(readFileSync(resolve(skillDir,path)).length>0,path);
      if(path!=='manifest.json') assert.equal(manifest.filesSha256[path],hash(path),'Refresh the bundle digest for '+path);
    }
    assert.deepEqual(Object.keys(manifest.filesSha256).sort(),manifest.bundle.filter((path:string)=>path!=='manifest.json').sort());
  } else t.diagnostic('Catalog regeneration only: refresh manifest digests and rerun without VHOUSE_REFRESH_SKILL_CATALOG.');
  t.diagnostic('Complete catalog: '+tools.length+' tools ('+tools.filter(t=>group(t)==='member').length+' member, '+tools.filter(t=>group(t)==='deployment').length+' deployment, '+tools.filter(t=>group(t)==='admin').length+' admin).');
});
