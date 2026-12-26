import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { startTestApp } from './test-app';
import { Database } from '../src/database';
import { registerAccount, verificationMailbox } from './auth-helpers';

test('Multi-role RBAC, full Admin REST API, and role-scoped site-wide Admin MCP', { timeout: 120000 }, async (t) => {
  process.env.ADMIN_ORIGIN = 'http://localhost:3002';
  process.env.NODE_ENV = 'test';
  delete process.env.COMMUNITY_ADMIN_HANDLES;
  const { app, base } = await startTestApp(t);
  const db = app.get(Database);

  async function request(path: string, method = 'GET', body?: unknown, cookie = '', extraHeaders: Record<string, string> = {}) {
    return fetch(`${base}${path}`, {
      method,
      headers: {
        Host: 'localhost:3000',
        'Content-Type': 'application/json',
        ...(cookie ? { Cookie: cookie } : {}),
        ...extraHeaders,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  const mailbox = verificationMailbox(t);
  async function register(handle: string) {
    return registerAccount(
      mailbox,
      (path, body) => request(path, 'POST', body),
      { handle, email: `${handle}@example.test`, name: handle, password: 'test-password-123' },
    );
  }

  const superCookie = await register('root-admin');
  const multiCookie = await register('multi-user');
  const scopedCookie = await register('scoped-editor');
  const memberCookie = await register('plain-member');

  const rootUser = await db.user.findUniqueOrThrow({ where: { handle: 'root-admin' } });
  const multiUser = await db.user.findUniqueOrThrow({ where: { handle: 'multi-user' } });
  const scopedUser = await db.user.findUniqueOrThrow({ where: { handle: 'scoped-editor' } });
  const superAdminRole = await db.role.findUniqueOrThrow({ where: { key: 'super_admin' } });

  await db.userRole.create({
    data: { userId: rootUser.id, roleId: superAdminRole.id, assignedById: rootUser.id },
  });

  // 1. Standard member cannot enter admin endpoints
  assert.equal((await request('/admin/me', 'GET', undefined, memberCookie)).status, 403);
  assert.equal((await request('/admin/overview', 'GET', undefined, memberCookie)).status, 403);
  assert.equal((await request('/admin/rbac/roles', 'GET', undefined, memberCookie)).status, 403);

  // 2. Super admin sees system roles and can manage custom roles
  const rolesRes = await request('/admin/rbac/roles', 'GET', undefined, superCookie);
  assert.equal(rolesRes.status, 200);
  const rolesJson = await rolesRes.json();
  assert.ok(rolesJson.data.some((r: { key: string }) => r.key === 'super_admin'));
  assert.ok(rolesJson.data.some((r: { key: string }) => r.key === 'editor'));
  assert.ok(rolesJson.data.some((r: { key: string }) => r.key === 'moderator'));

  const createRoleRes = await request(
    '/admin/rbac/roles',
    'POST',
    {
      key: 'blog_mcp_editor',
      name: 'سردبیر بلاگ MCP',
      description: 'فقط دسترسی مدیریت بلاگ و MCP ادمین',
      color: 'purple',
      permissions: ['admin.access', 'dashboard.read', 'mcp.admin', 'articles.manage'],
    },
    superCookie,
  );
  assert.equal(createRoleRes.status, 201);
  const customRole = await createRoleRes.json();
  assert.equal(customRole.key, 'blog_mcp_editor');

  // Cannot delete system role
  assert.equal((await request(`/admin/rbac/roles/${superAdminRole.id}`, 'DELETE', undefined, superCookie)).status, 400);

  // Temp role create & delete
  const tempRoleRes = await request('/admin/rbac/roles', 'POST', { key: 'temp_role', name: 'موقت' }, superCookie);
  assert.equal(tempRoleRes.status, 201);
  const tempRole = await tempRoleRes.json();
  assert.equal((await request(`/admin/rbac/roles/${tempRole.id}`, 'DELETE', undefined, superCookie)).status, 200);

  // 3. Multi-role assignment (editor + moderator) and effective union
  const assignMultiRes = await request(
    `/admin/users/${multiUser.id}/roles`,
    'PUT',
    { roleKeys: ['editor', 'moderator'] },
    superCookie,
  );
  assert.equal(assignMultiRes.status, 200);
  const assignedMulti = await assignMultiRes.json();
  assert.deepEqual(assignedMulti.roleKeys.sort(), ['editor', 'moderator']);
  assert.ok(assignedMulti.permissions.includes('articles.manage'));
  assert.ok(assignedMulti.permissions.includes('reports.manage'));
  assert.ok(!assignedMulti.permissions.includes('rbac.manage'));

  const multiAuthMe = await (await request('/auth/me', 'GET', undefined, multiCookie)).json();
  assert.equal(multiAuthMe.isAdmin, true);
  assert.equal(multiAuthMe.canUseAdminMcp, true);
  assert.equal(multiAuthMe.roles.length, 2);

  // Multi-user can moderate reports and create articles, but cannot touch RBAC
  assert.equal((await request('/admin/rbac/roles', 'POST', { key: 'x', name: 'x' }, multiCookie)).status, 403);

  // Last super_admin cannot be stripped
  assert.equal(
    (await request(`/admin/users/${rootUser.id}/roles`, 'PUT', { roleKeys: ['member'] }, superCookie)).status,
    400,
  );

  // 4. Admin REST API CRUD across blog/articles, community, newsletter, subscriptions
  const blockedBlogRes = await request(
    '/admin/articles',
    'POST',
    {
      slug: 'admin-rest-blog',
      title: 'پست بلاگ از پنل ادمین',
      summary: 'خلاصه تستی برای بررسی ایجاد پست بلاگ از طریق API ادمین.',
      body: 'متن کامل مقاله بلاگ برای تست پنل ادمین وی‌هاوس.',
      kind: 'blog',
      published: true,
      featured: true,
    },
    multiCookie,
  );
  assert.equal(blockedBlogRes.status, 403);
  assert.equal((await request('/hub/articles/admin-rest-blog')).status, 404);

  const blogDraftRes = await request(
    '/admin/articles',
    'POST',
    {
      slug: 'admin-rest-blog',
      title: 'پست بلاگ از پنل ادمین',
      summary: 'خلاصه تستی برای بررسی ایجاد پست بلاگ از طریق API ادمین.',
      body: 'متن کامل مقاله بلاگ برای تست پنل ادمین وی‌هاوس.',
      kind: 'blog',
      published: false,
      featured: true,
    },
    multiCookie,
  );
  assert.equal(blogDraftRes.status, 201);
  assert.equal((await request('/hub/articles/admin-rest-blog')).status, 404);

  const articleRes = await request(
    '/admin/articles',
    'POST',
    {
      slug: 'admin-rest-story',
      title: 'داستان از پنل ادمین',
      summary: 'خلاصه تستی برای بررسی ایجاد داستان از طریق API ادمین.',
      body: 'متن کامل داستان برای تست پنل ادمین وی‌هاوس.',
      kind: 'story',
      published: true,
      featured: true,
    },
    multiCookie,
  );
  assert.equal(articleRes.status, 201);
  const createdArticle = await articleRes.json();
  assert.equal(createdArticle.slug, 'admin-rest-story');

  const publicStory = await request('/hub/articles/admin-rest-story');
  assert.equal(publicStory.status, 200);

  const adminPostRes = await request(
    '/admin/posts',
    'POST',
    { kind: 'discussion', title: 'بحث ادمین', body: 'متن بحث آزمایشی در جامعه.', featured: true },
    multiCookie,
  );
  assert.equal(adminPostRes.status, 201);
  const adminPost = await adminPostRes.json();

  const reportRes = await request('/hub/reports', 'POST', { postId: adminPost.id, reason: 'گزارش تستی' }, memberCookie);
  assert.equal(reportRes.status, 201);
  const report = await reportRes.json();
  const resolvedRes = await request(`/admin/reports/${report.id}`, 'PATCH', { resolved: true, hidePost: true }, multiCookie);
  assert.equal(resolvedRes.status, 200);
  assert.equal((await request(`/posts/${adminPost.id}`)).status, 404);

  const subRes = await request(
    '/admin/subscriptions',
    'POST',
    { handle: 'plain-member', status: 'active', days: 45 },
    superCookie,
  );
  assert.equal(subRes.status, 201);
  assert.equal((await request('/admin/subscriptions', 'GET', undefined, superCookie)).status, 200);

  // 5. MCP access: member vs super_admin vs scoped custom role + live revocation
  async function createApiKey(cookie: string, name: string, allowAdmin=false) {
    const res = await request('/agent/api-keys', 'POST', { name, allowAdmin }, cookie);
    assert.equal(res.status, 201);
    return (await res.json()).token as string;
  }

  async function connectMcp(token: string) {
    const client = new Client({ name: 'test-mcp-client', version: '1.0.0' });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
        requestInit: { headers: { Authorization: `Bearer ${token}` } },
      }),
    );
    return client;
  }

  // 5a. Standard member gets zero admin_* tools
  const memberToken = await createApiKey(memberCookie, 'member-key');
  const memberMcp = await connectMcp(memberToken);
  t.after(() => memberMcp.close());
  const memberTools = (await memberMcp.listTools()).tools.map((tool) => tool.name);
  assert.ok(memberTools.includes('prepare_project'));
  assert.ok(!memberTools.some((name) => name.startsWith('admin_')));

  assert.equal((await request('/agent/api-keys','POST',{name:'forged',allowAdmin:true},memberCookie)).status,403);
  const memberOnlyRoot = await connectMcp(await createApiKey(superCookie,'ordinary-root-client'));
  assert.ok(!(await memberOnlyRoot.listTools()).tools.some(tool=>tool.name.startsWith('admin_')));
  await memberOnlyRoot.close();
  const accountResponse=await request('/agent/access/account','GET',undefined,superCookie);
  assert.equal(accountResponse.headers.get('cache-control'),'no-store');
  assert.deepEqual(await accountResponse.json(),{id:rootUser.id,name:rootUser.name,handle:rootUser.handle,canUseAdminMcp:true});
  assert.equal((await request('/agent/api-keys','GET',undefined,superCookie,{'x-vhouse-expected-user':scopedUser.id})).status,409);
  assert.equal((await request('/agent/connections','GET',undefined,superCookie,{'x-vhouse-expected-user':scopedUser.id})).status,409);
  assert.equal((await request('/agent/api-keys/browser','POST',{name:'missing-bound-account'},superCookie)).status,400);
  assert.equal((await request('/agent/api-keys/browser','POST',{name:'wrong-bound-account',expectedUserId:scopedUser.id},superCookie)).status,409);
  assert.equal(await db.agentApiKey.count({where:{name:'wrong-bound-account'}}),0);
  const bound=await request('/agent/api-keys/browser','POST',{name:'bound-account',expectedUserId:scopedUser.id},scopedCookie);
  assert.equal(bound.status,201);
  assert.equal((await request('/agent/api-keys/browser','POST',{name:'forged-bound-admin',expectedUserId:scopedUser.id,allowAdmin:true},memberCookie)).status,409);
  const response = await request('/agent/api-keys','POST',{name:'one-time-key',allowInbox:true,allowDeployments:true},superCookie);
  assert.equal(response.status,201);
  assert.equal(response.headers.get('cache-control'),'no-store');
  const oneTime = await response.json();
  assert.deepEqual(oneTime.scopes,['vhouse:manage','vhouse:deploy','vhouse:inbox']);
  const list = await request('/agent/api-keys','GET',undefined,superCookie);
  assert.equal(list.headers.get('cache-control'),'no-store');
  const listBody = await list.text();
  assert.ok(!listBody.includes(oneTime.token)&&!listBody.includes('keyHash'));
  assert.equal((await request('/agent/api-keys/'+oneTime.id,'DELETE',undefined,memberCookie)).status,404);
  assert.equal((await request('/agent/api-keys?after='+oneTime.id,'GET',undefined,memberCookie)).status,404);
  const disposable = await connectMcp(oneTime.token);
  assert.equal((await request('/agent/api-keys/'+oneTime.id,'DELETE',undefined,superCookie)).status,200);
  const revoked = await request('/mcp','POST',{jsonrpc:'2.0',id:1,method:'tools/list',params:{}},'',{Authorization:'Bearer '+oneTime.token,Accept:'application/json, text/event-stream'});
  assert.equal(revoked.status,401);
  await disposable.close();
  await db.agentApiKey.createMany({data:Array.from({length:101},(_,i)=>({
    userId:rootUser.id,name:'older-fixture-'+i,keyHash:'fixture-hash-'+i,prefix:'fixture…',
    scopes:['vhouse:manage'],createdAt:new Date(2020,0,1),expiresAt:new Date(2020,1,1)
  }))});
  const firstPage=await (await request('/agent/api-keys','GET',undefined,superCookie)).json();
  assert.equal(firstPage.length,100);
  const secondPage=await (await request('/agent/api-keys?after='+firstPage.at(-1).id,'GET',undefined,superCookie)).json();
  assert.equal(secondPage.length,3);
  assert.equal(new Set([...firstPage,...secondPage].map(key=>key.id)).size,103);
  // 5b. Super admin gets full site-wide admin MCP tools and can publish blog + assign roles via MCP
  const superToken = await createApiKey(superCookie, 'super-admin-key', true);
  const superMcp = await connectMcp(superToken);
  t.after(() => superMcp.close());
  const superTools = (await superMcp.listTools()).tools.map((tool) => tool.name);
  for (const expected of [
    'admin_get_overview',
    'admin_list_articles',
    'admin_save_article',
    'admin_list_projects',
    'admin_list_users',
    'admin_set_user_roles',
    'admin_list_posts',
    'admin_list_setups',
    'admin_list_groups',
    'admin_list_reports',
    'admin_get_newsletter',
    'admin_list_advertising',
    'admin_list_subscriptions',
  ]) {
    assert.ok(superTools.includes(expected), `super_admin MCP must expose ${expected}`);
  }

  const mcpBlogRes = await superMcp.callTool({
    name: 'admin_save_article',
    arguments: {
      slug: 'mcp-published-blog',
      title: 'مقاله بلاگ منتشرشده با MCP',
      summary: 'این مقاله مستقیماً توسط ابزار ادمین MCP ایجاد و منتشر شده است.',
      body: 'محتوای کامل مقاله بلاگ ایجادشده توسط دستیار ادمین MCP.',
      kind: 'blog',
      published: true,
      featured: true,
    },
  });
  assert.ok(!mcpBlogRes.isError, JSON.stringify(mcpBlogRes));
  const fetchedMcpBlog = await request('/hub/articles/mcp-published-blog');
  assert.equal(fetchedMcpBlog.status, 200);
  assert.equal((await fetchedMcpBlog.json()).title, 'مقاله بلاگ منتشرشده با MCP');

  // Tools directory through admin MCP: create (approved), reject duplicates, edit, moderate.
  for (const expected of ['admin_list_tools', 'admin_get_tool', 'admin_create_tool', 'admin_update_tool', 'admin_moderate_tool']) {
    assert.ok(superTools.includes(expected), `super_admin MCP must expose ${expected}`);
  }
  const toolText = (result: Awaited<ReturnType<typeof superMcp.callTool>>) =>
    JSON.parse((result.content as { type: string; text: string }[])[0].text);
  const mcpTool = await superMcp.callTool({
    name: 'admin_create_tool',
    arguments: {
      name: 'MCP Test Agent',
      tagline: 'ایجنت آزمایشی که از طریق MCP اضافه شده است',
      description: 'ابزاری نمونه برای آزمودن افزودن ابزار از طریق ابزارهای ادمین MCP.',
      website: 'https://github.com/example/mcp-test-agent',
      category: 'cli',
      tags: ['open_source'],
      pricing: 'open_source',
      catalogId: 'harness/claude-code',
    },
  });
  assert.ok(!mcpTool.isError, JSON.stringify(mcpTool));
  const createdTool = toolText(mcpTool);
  assert.equal(createdTool.status, 'approved');
  assert.equal(createdTool.worksFromIran, 'unknown');
  const publicTool = await request(`/tools/${createdTool.slug}`);
  assert.equal(publicTool.status, 200);

  const duplicateTool = await superMcp.callTool({
    name: 'admin_create_tool',
    arguments: {
      name: 'mcp-test-agent', tagline: 'نام تکراری که باید رد شود', description: 'این ابزار نام تکراری دارد و نباید ثبت شود.',
      website: 'https://other.example.test', category: 'cli', pricing: 'free',
    },
  });
  assert.ok(duplicateTool.isError, 'duplicate tool names are rejected');

  const updatedTool = await superMcp.callTool({
    name: 'admin_update_tool',
    arguments: { id: createdTool.id, data: { worksFromIran: 'yes', pricing: 'freemium' } },
  });
  assert.ok(!updatedTool.isError, JSON.stringify(updatedTool));
  const afterUpdate = toolText(updatedTool);
  assert.equal(afterUpdate.worksFromIran, 'yes');
  assert.equal(afterUpdate.pricing, 'freemium');
  assert.equal(afterUpdate.persianSupport, 'unknown', 'omitted fields keep their values');
  assert.equal(afterUpdate.catalogId, 'harness/claude-code');

  const pendingTool = toolText(await superMcp.callTool({
    name: 'admin_create_tool',
    arguments: {
      name: 'Queued Builder', tagline: 'ابزاری که در صف بررسی می‌ماند', description: 'این ابزار با وضعیت در انتظار ساخته می‌شود تا تأیید شود.',
      website: 'https://queued-builder.example.test', category: 'app_builder', tags: ['web'], pricing: 'freemium', status: 'pending',
    },
  }));
  assert.equal(pendingTool.status, 'pending');
  assert.equal((await request(`/tools/${pendingTool.slug}`)).status, 404);
  const queue = toolText(await superMcp.callTool({ name: 'admin_list_tools', arguments: {} }));
  assert.ok(queue.data.some((tool: { id: string }) => tool.id === pendingTool.id));
  const approved = await superMcp.callTool({ name: 'admin_moderate_tool', arguments: { id: pendingTool.id, status: 'approved' } });
  assert.ok(!approved.isError, JSON.stringify(approved));
  assert.equal((await request(`/tools/${pendingTool.slug}`)).status, 200);

  const mcpAssignRes = await superMcp.callTool({
    name: 'admin_set_user_roles',
    arguments: {
      userId: scopedUser.id,
      roleKeys: ['blog_mcp_editor'],
    },
  });
  assert.ok(!mcpAssignRes.isError, JSON.stringify(mcpAssignRes));

  // 5c. Scoped custom role sees ONLY allowed tools (articles + overview)
  const scopedToken = await createApiKey(scopedCookie, 'scoped-key', true);
  const scopedMcp = await connectMcp(scopedToken);
  t.after(() => scopedMcp.close());
  const scopedTools = (await scopedMcp.listTools()).tools.map((tool) => tool.name);
  assert.ok(scopedTools.includes('admin_get_overview'));
  assert.ok(scopedTools.includes('admin_list_articles'));
  assert.ok(scopedTools.includes('admin_save_article'));
  assert.ok(scopedTools.includes('admin_delete_article'));
  assert.ok(!scopedTools.includes('admin_set_user_roles'));
  assert.ok(!scopedTools.includes('admin_delete_project'));
  assert.ok(!scopedTools.includes('admin_send_newsletter_issue'));
  assert.ok(!scopedTools.includes('admin_create_tool'));

  const scopedSave = await scopedMcp.callTool({
    name: 'admin_save_article',
    arguments: {
      slug: 'scoped-editor-story',
      title: 'داستان ساخته شده با نقش محدود',
      summary: 'تست دسترسی محدود برای نقش سفارشی بلاگ و داستان.',
      body: 'متن داستان تستی با نقش سفارشی.',
      kind: 'story',
      published: false,
    },
  });
  assert.ok(!scopedSave.isError);

  // 5d. Revoking role immediately removes admin tools from the MCP session
  const revokeRes = await request(
    `/admin/users/${scopedUser.id}/roles`,
    'PUT',
    { roleKeys: ['member'] },
    superCookie,
  );
  assert.equal(revokeRes.status, 200);

  const toolsAfterRevoke = (await scopedMcp.listTools()).tools.map((tool) => tool.name);
  assert.ok(!toolsAfterRevoke.some((name) => name.startsWith('admin_')));
  await assert.rejects(
    () => scopedMcp.callTool({ name: 'admin_list_articles', arguments: {} }),
    /not found/i,
  );
});
