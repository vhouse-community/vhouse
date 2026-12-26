import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { createApp } from '../src/app';
import { Database } from '../src/database';
import { IntegrationsService } from '../src/integrations';
import { registerAccount, verificationMailbox } from './auth-helpers';

test('Blog Markdown writes, permissions and visibility', { timeout: 120000 }, async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'vhouse-blog-'));
  process.env.DATABASE_URL = `file:${join(dir, 'blog.db')}`;
  process.env.APP_ORIGIN = 'http://localhost:3000';
  process.env.ADMIN_ORIGIN = 'http://localhost:3002';
  process.env.NODE_ENV = 'test';
  process.env.COMMUNITY_ADMIN_HANDLES = 'blog-editor';

  await writeFile(join(dir, 'blog.db'), '');
  execFileSync(process.execPath, [require.resolve('prisma/build/index.js'), 'db', 'push'], { stdio: 'pipe' });

  const app = await createApp(false);
  t.after(async () => {
    await app.close();
    await rm(dir, { recursive: true, force: true });
  });
  await app.listen(0, '127.0.0.1');
  const base = await app.getUrl();
  const db = app.get(Database);
  // Inspect queued publications without running the external delivery worker.
  app.get(IntegrationsService).onModuleDestroy();
  await db.integrationDestination.create({
    data: {
      provider: 'telegram', name: 'Test group', target: '@example', encryptedSecret: 'unused',
      enabled: true, events: ['article.published', 'story.published'],
    },
  });
  const deliveries = (entityId: string) => db.integrationDelivery.findMany({
    where: { entityId }, select: { payload: true },
  });

  async function request(path: string, method = 'GET', body?: unknown, cookie = '') {
    return fetch(`${base}${path}`, {
      method,
      headers: {
        Host: 'localhost:3000',
        'Content-Type': 'application/json',
        ...(cookie ? { Cookie: cookie } : {}),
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

  const editor = await register('blog-editor');
  const memberCookie = await register('blog-reader');
  const scopedCookie = await register('blog-writer');
  const scopedUser = await db.user.findUniqueOrThrow({ where: { handle: 'blog-writer' } });
  const blog = {
    slug: 'markdown-post', kind: 'blog', title: 'Release notes', summary: 'Notes from a fictional maker.',
    body: '## گزارش\n\nمی‌نویسم **سلام**\n\n[Source](https://example.org/notes)',
    premium: true, featured: true, audioUrl: 'https://example.org/audio.mp3',
  };
  const unsafeBlog = { ...blog, body: '<script>rejectedBody</script>' };
  const detail = '/hub/articles/' + blog.slug;
  const patch = (values: object) => request('/admin/articles/' + blog.slug, 'PATCH', values, editor);
  const stored = () => db.article.findUnique({ where: { slug: blog.slug } });

  await t.test('all blog writes validate Markdown and preserve omitted fields', async () => {
    assert.equal((await request('/admin/articles', 'POST', blog, memberCookie)).status, 403);
    for (const path of ['/admin/articles', '/hub/admin/articles']) {
      const invalid = await request(path, 'POST', unsafeBlog, editor);
      assert.equal(invalid.status, 400);
      assert.doesNotMatch(await invalid.text(), /rejectedBody/);
    }
    assert.equal(await stored(), null);
    assert.equal((await request('/hub/admin/articles', 'POST', blog, editor)).status, 201);
    const original = await stored();
    assert.equal(original?.body, blog.body);
    assert.deepEqual(await deliveries(original.id), []);
    for (const path of ['/admin/articles', '/hub/admin/articles']) {
      assert.equal((await request(path, 'POST', unsafeBlog, editor)).status, 400);
    }
    for (const body of ['x', 'x'.repeat(12001), '##', '[bad](data:text/html,example)']) {
      assert.equal((await patch({ body, published: true })).status, 400);
    }
    assert.deepEqual(await stored(), original);
    assert.equal((await patch({ body: 'x'.repeat(12000) })).status, 200);
    assert.equal((await patch({ body: 'ok' })).status, 200);
    assert.equal((await patch({ body: blog.body })).status, 200);
    assert.equal((await patch({ title: 'Revised notes' })).status, 200);
    const updated = await stored();
    assert.equal(updated?.body, blog.body);
    assert.equal(updated?.featured, true);
    assert.equal(updated?.premium, true);
    assert.equal(updated?.audioUrl, blog.audioUrl);
  });

  await t.test('only authorized readers receive draft and Plus content', async () => {
    const read = (cookie = '') => request(detail, 'GET', undefined, cookie);
    const list = async () => (await (await request('/hub/articles?kind=blog')).json())
      .find((item: {slug: string}) => item.slug === blog.slug);
    assert.equal(await list(), undefined);
    for (const cookie of ['', memberCookie]) assert.equal((await read(cookie)).status, 404);
    assert.equal((await (await read(editor)).json()).body, blog.body);
    assert.equal((await patch({ published: true })).status, 403);
    const draftArticle = await stored();
    assert.ok(draftArticle);
    const submission = await db.blogSubmission.create({ data: {
      authorId: draftArticle.authorId, articleId: draftArticle.id, baseVersion: draftArticle.contentVersion,
      status: 'pending', submittedAt: new Date(), revision: 1,
      title: draftArticle.title, summary: draftArticle.summary, body: draftArticle.body,
      proposedSlug: draftArticle.slug, projectSlug: draftArticle.projectSlug,
    } });
    assert.equal(
      (await request(`/admin/blog-submissions/${submission.id}/review`, 'POST', { decision: 'approve', revision: 1 }, editor)).status,
      200,
    );
    const article = await stored();
    assert.ok(article);
    assert.deepEqual(await deliveries(article.id), [
      { payload: { slug: article.slug, name: article.title, tagline: article.summary } },
    ]);
    const item = await list();
    assert.ok(item && !('body' in item) && !('audioUrl' in item));
    for (const cookie of ['', memberCookie]) {
      const locked = await (await read(cookie)).json();
      assert.equal(locked.locked, true);
      assert.equal(locked.body, '');
      assert.equal(locked.audioUrl, '');
    }
    assert.equal((await request('/hub/subscription/trial', 'POST', undefined, memberCookie)).status, 201);
    for (const cookie of [memberCookie, editor]) {
      const open = await (await read(cookie)).json();
      assert.equal(open.body, blog.body);
      assert.equal(open.audioUrl, blog.audioUrl);
    }
    assert.equal((await patch({ published: false })).status, 200);
    assert.equal((await read(memberCookie)).status, 404);
  });

  await t.test('text from another kind must be validated when converted to a blog', async () => {
    assert.equal((await patch({ kind: 'story', body: '<b>plain story</b>' })).status, 200);
    assert.equal((await patch({ kind: 'blog' })).status, 400);
    assert.equal((await stored())?.kind, 'story');
    assert.equal((await patch({ kind: 'blog', body: blog.body })).status, 200);
  });

  await t.test('create-only staff cannot overwrite an existing slug', async () => {
    const role = await request('/admin/rbac/roles', 'POST', {
      key: 'article_writer', name: 'Writer', permissions: ['admin.access', 'articles.create'],
    }, editor);
    assert.equal(role.status, 201);
    const assigned = await request(`/admin/users/${scopedUser.id}/roles`, 'PUT', { roleKeys: ['article_writer'] }, editor);
    assert.equal(assigned.status, 200);
    assert.equal((await request('/admin/articles', 'POST', { ...blog, slug: 'new-slug', published: true }, scopedCookie)).status, 403);
    const draftCreated = await request('/admin/articles', 'POST', { ...blog, slug: 'new-slug', published: false }, scopedCookie);
    assert.equal(draftCreated.status, 201);
    assert.equal((await deliveries((await draftCreated.json()).id)).length, 0);
    const storyCreated = await request('/admin/articles', 'POST', { ...blog, kind: 'story', slug: 'new-story', published: true }, scopedCookie);
    assert.equal(storyCreated.status, 201);
    assert.equal((await deliveries((await storyCreated.json()).id)).length, 1);
    assert.equal((await request('/admin/articles', 'POST', { ...blog, body: 'replacement', published: false }, scopedCookie)).status, 403);
    assert.equal((await stored())?.body, blog.body);
  });

  await t.test('legacy hub publication queues one delivery across retries for non-blogs and blocks unapproved blogs', async () => {
    assert.equal((await request('/hub/admin/articles', 'POST', { ...blog, slug: 'hub-blog', published: true }, editor)).status, 403);
    const post = { ...blog, kind: 'story', slug: 'hub-story', published: true };
    for (let attempt = 0; attempt < 2; attempt++) {
      assert.equal((await request('/hub/admin/articles', 'POST', post, editor)).status, 201);
    }
    const article = await db.article.findUniqueOrThrow({ where: { slug: post.slug } });
    assert.equal((await deliveries(article.id)).length, 1);
  });

  await t.test('MCP can publish and update Markdown while rejecting unsafe bodies', async t => {
    const key = await request('/agent/api-keys', 'POST', { name: 'editor-key',allowAdmin:true }, editor);
    assert.equal(key.status, 201);
    const { token } = await key.json();
    const client = new Client({ name: 'blog-test', version: '1.0.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }));
    t.after(() => client.close());
    const post = { ...blog, slug: 'mcp-blog', published: true, premium: false };
    const created = await client.callTool({ name: 'admin_save_article', arguments: post });
    assert.ok(!created.isError);
    const publicPost = await request('/hub/articles/' + post.slug);
    assert.equal(publicPost.status, 200);
    assert.equal((await publicPost.json()).body, post.body);

    const rejected = await client.callTool({ name: 'admin_save_article', arguments: { ...post, body: unsafeBlog.body } });
    assert.equal(rejected.isError, true);
    assert.doesNotMatch(JSON.stringify(rejected), /rejectedBody/);
    assert.equal((await (await request('/hub/articles/' + post.slug)).json()).body, post.body);

    const revised = { ...post, body: post.body + '\n\n## Update' };
    const saved = await client.callTool({ name: 'admin_save_article', arguments: revised });
    assert.ok(!saved.isError);
    assert.equal((await (await request('/hub/articles/' + post.slug)).json()).body, revised.body);
    const article = await db.article.findUniqueOrThrow({ where: { slug: post.slug } });
    assert.equal((await deliveries(article.id)).length, 1);
    const approvals = await db.blogSubmission.findMany({ where: { articleId: article.id }, orderBy: { baseVersion: 'asc' } });
    assert.deepEqual(approvals.map(row => row.body), [post.body, revised.body]);
    assert.ok(approvals.every(row => row.status === 'approved' && row.decidedAt && row.reviewerId === article.authorId));

    const legacy = { ...post, slug: 'grandfathered' };
    const existing = await db.article.create({ data: { ...legacy, authorId: article.authorId } });
    for (let i = 0; i < 2; i++) {
      const result = await client.callTool({ name: 'admin_save_article', arguments: legacy });
      assert.ok(!result.isError);
    }
    assert.equal(await db.blogSubmission.count({ where: { articleId: existing.id, status: 'approved' } }), 1);
    assert.deepEqual(await deliveries(existing.id), []);

    const other = await db.article.create({ data: { ...post, slug: 'another-writer', authorId: scopedUser.id } });
    const takeover = await client.callTool({ name: 'admin_save_article', arguments: { ...revised, slug: other.slug } });
    assert.equal(takeover.isError, true);
    assert.deepEqual(await db.article.findUnique({ where: { id: other.id } }), other);
    assert.equal(await db.blogSubmission.count({ where: { articleId: other.id } }), 0);
  });

  await t.test('an editor with article and MCP access cannot self-approve a blog', async t => {
    const assigned = await request(`/admin/users/${scopedUser.id}/roles`, 'PUT', { roleKeys: ['editor'] }, editor);
    assert.equal(assigned.status, 200);
    const key = await request('/agent/api-keys', 'POST', { name: 'scoped-key',allowAdmin:true }, scopedCookie);
    const { token } = await key.json();
    const client = new Client({ name: 'scoped-blog', version: '1.0.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }));
    t.after(() => client.close());
    const post = { ...blog, slug: 'ordinary-save' };
    const saved = await client.callTool({ name: 'admin_save_article', arguments: post });
    assert.ok(!saved.isError);
    const original = await db.article.findUniqueOrThrow({ where: { slug: post.slug } });
    const denied = await client.callTool({ name: 'admin_save_article', arguments: { ...post, published: true } });
    assert.equal(denied.isError, true);
    assert.deepEqual(await db.article.findUnique({ where: { slug: post.slug } }), original);
    assert.equal(await db.blogSubmission.count({ where: { articleId: original.id } }), 0);
  });
});
