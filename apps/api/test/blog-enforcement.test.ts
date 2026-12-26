import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { Database } from '../src/database';
import { newToken, sessionCookie, tokenHash } from '../src/identity';
import { IntegrationsService } from '../src/integrations';
import { startTestApp } from './test-app';

test('Blog approval enforcement across existing publishing and reading paths', { timeout: 120000 }, async t => {
  process.env.NODE_ENV = 'test';
  process.env.COMMUNITY_ADMIN_HANDLES = '';
  process.env.BLOG_SUBMISSIONS_ENABLED = 'true';
  const { app, base } = await startTestApp(t);
  const db = app.get(Database);
  app.get(IntegrationsService).onModuleDestroy();
  await db.integrationDestination.create({ data: {
    provider: 'telegram', name: 'Test channel', target: '@example', encryptedSecret: 'unused',
    enabled: true, events: ['article.published'],
  } });

  async function account(handle: string, roleKey: string) {
    const user = await db.user.create({ data: {
      name: handle, handle, email: handle + '@example.test',
      userRoles: { create: { role: { connect: { key: roleKey } } } },
    } });
    const token = newToken();
    await db.session.create({ data: {
      userId: user.id, tokenHash: tokenHash(token), expiresAt: new Date(Date.now() + 120000),
    } });
    return { id: user.id, handle, cookie: sessionCookie + '=' + token };
  }

  function request(cookie: string, path: string, method = 'GET', data?: unknown) {
    return fetch(base + path, {
      method,
      headers: {
        Host: 'localhost:3000',
        'Content-Type': 'application/json',
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
  }

  async function mcpClient(cookie: string, name: string) {
    const keyRes = await request(cookie, '/agent/api-keys', 'POST', { name,allowAdmin:true });
    assert.equal(keyRes.status, 201);
    const { token } = await keyRes.json();
    const client = new Client({ name, version: '1.0.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL(base + '/mcp'), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }));
    t.after(() => client.close());
    return client;
  }

  const author = await account('member-author', 'member');
  const reader = await account('member-reader', 'member');
  const admin = await account('review-admin', 'admin');
  const superAdmin = await account('root-reviewer', 'super_admin');
  const editor = await account('staff-editor', 'editor');

  const createOnlyRole = await request(superAdmin.cookie, '/admin/rbac/roles', 'POST', {
    key: 'create_only_writer', name: 'Create only', permissions: ['admin.access', 'articles.create'],
  });
  assert.equal(createOnlyRole.status, 201);
  const creator = await account('create-only', 'create_only_writer');

  const validBlog = {
    title: 'Enforcement post', summary: 'A fictional summary for testing.',
    body: '## گزارش\n\nمی‌نویسم **سلام**\n[Source](https://example.org/notes)',
    kind: 'blog' as const,
  };

  await t.test('generic admin REST and legacy hub saves cannot publish a blog directly', async () => {
    for (const actor of [superAdmin, admin, editor, creator]) {
      for (const route of ['/admin/articles', '/hub/admin/articles']) {
        const slug = `direct-${actor.handle}-${route.includes('hub') ? 'hub' : 'rest'}`;
        const res = await request(actor.cookie, route, 'POST', { ...validBlog, slug, published: true });
        assert.equal(res.status, 403, `${actor.handle} on ${route} must not publish blog`);
        assert.equal(await db.article.findUnique({ where: { slug } }), null);
      }
    }
    assert.equal(await db.integrationDelivery.count({ where: { event: 'article.published' } }), 0);

    // Private unpublished blog drafts can still be created by permitted staff, without going live.
    const draftRes = await request(creator.cookie, '/admin/articles', 'POST', {
      ...validBlog, slug: 'creator-draft-blog', published: false,
    });
    assert.equal(draftRes.status, 201);
    const created = await db.article.findUniqueOrThrow({ where: { slug: 'creator-draft-blog' } });
    assert.equal(created.published, false);
    assert.equal((await request('', '/hub/articles/creator-draft-blog')).status, 404);

    // Create-only staff still cannot overwrite an existing slug.
    assert.equal(
      (await request(creator.cookie, '/admin/articles', 'POST', {
        ...validBlog, slug: 'creator-draft-blog', body: 'Updated', published: false,
      })).status,
      403,
    );
  });

  await t.test('PATCH, slug upserts and MCP cannot publish, alter or hijack member blogs', async () => {
    const memberDraft = await db.article.create({ data: {
      ...validBlog, slug: 'member-unpublished', authorId: author.id, published: false, contentVersion: 1,
    } });
    const memberLive = await db.article.create({ data: {
      ...validBlog, slug: 'member-live', authorId: author.id, published: true,
      publishedAt: new Date('2026-02-01'), contentVersion: 2,
      featured: false, premium: false, audioUrl: 'https://example.org/a.mp3',
    } });
    const pendingEdit = await db.blogSubmission.create({ data: {
      authorId: author.id, articleId: memberLive.id, baseVersion: 2, status: 'pending',
      submittedAt: new Date(), revision: 1,
      title: 'Proposed live edit', summary: 'Proposed summary waiting for review.',
      body: '## Proposed\n\nShould not appear before approval.',
    } });

    // Cannot publish, alter or switch kind on an unpublished member blog via PATCH.
    for (const [actor, payload] of [
      [superAdmin, { published: true }],
      [admin, { published: true }],
      [editor, { published: true }],
      [admin, { title: 'Hijacked' }],
      [editor, { body: 'Hijacked body' }],
      [admin, { slug: 'renamed-member' }],
      [admin, { kind: 'story' }],
      [editor, { kind: 'story', published: true }],
    ] as const) {
      assert.equal(
        (await request(actor.cookie, `/admin/articles/${memberDraft.id}`, 'PATCH', payload)).status,
        403,
        `${actor.handle} PATCH ${JSON.stringify(payload)} on memberDraft must be rejected`,
      );
    }
    assert.deepEqual(await db.article.findUnique({ where: { id: memberDraft.id } }), memberDraft);

    // Cannot edit live blog content or submit an inherited published: true switch via PATCH.
    for (const [actor, payload] of [
      [superAdmin, { published: true }],
      [admin, { published: true, featured: true }],
      [editor, { title: 'Changed live title' }],
      [admin, { summary: 'Changed live summary text.' }],
      [admin, { body: '## Changed live body' }],
      [admin, { projectSlug: 'missing-or-other' }],
      [admin, { slug: 'changed-live-slug' }],
      [admin, { kind: 'story' }],
      [editor, { published: false, body: 'Hijacked while unpublishing' }],
    ] as const) {
      assert.equal(
        (await request(actor.cookie, `/admin/articles/${memberLive.id}`, 'PATCH', payload)).status,
        403,
        `${actor.handle} PATCH ${JSON.stringify(payload)} on memberLive must be rejected`,
      );
    }
    // Slug collisions via generic POST or legacy hub cannot alter, unpublish or hijack member blogs.
    for (const [actor, route, payload] of [
      [admin, '/admin/articles', { ...validBlog, slug: memberLive.slug, published: true }],
      [admin, '/admin/articles', { ...validBlog, slug: memberLive.slug, published: false }],
      [editor, '/hub/admin/articles', { ...validBlog, slug: memberLive.slug, published: true }],
      [admin, '/hub/admin/articles', { ...validBlog, slug: memberLive.slug, kind: 'story', published: true }],
    ] as const) {
      assert.equal((await request(actor.cookie, route, 'POST', payload)).status, 403);
    }

    // Even admin MCP admin_save_article cannot touch another author's blog (published: true or false, or kind change).
    const adminMcp = await mcpClient(admin.cookie, 'admin-enforcement');
    for (const args of [
      { ...validBlog, slug: memberLive.slug, published: true, body: 'MCP takeover' },
      { ...validBlog, slug: memberLive.slug, published: false, body: 'MCP silent overwrite' },
      { ...validBlog, slug: memberLive.slug, kind: 'story', published: true },
      { ...validBlog, slug: memberDraft.slug, published: false, body: 'MCP draft overwrite' },
    ]) {
      const res = await adminMcp.callTool({ name: 'admin_save_article', arguments: args });
      assert.equal(res.isError, true, `MCP must reject ${JSON.stringify(args)}`);
    }
    assert.deepEqual(await db.article.findUnique({ where: { id: memberLive.id } }), memberLive);
    assert.deepEqual(await db.blogSubmission.findUnique({ where: { id: pendingEdit.id } }), pendingEdit);
  });

  await t.test('converting a non-blog article into a blog cannot bypass approval', async () => {
    const liveStory = await db.article.create({ data: {
      ...validBlog, slug: 'live-story', kind: 'story', authorId: admin.id, published: true,
    } });
    const otherDraftStory = await db.article.create({ data: {
      ...validBlog, slug: 'other-draft-story', kind: 'story', authorId: author.id, published: false,
    } });

    // Published story cannot be converted into a published blog (omitting published or setting published: true).
    assert.equal((await request(admin.cookie, `/admin/articles/${liveStory.id}`, 'PATCH', { kind: 'blog' })).status, 403);
    assert.equal((await request(admin.cookie, `/admin/articles/${liveStory.id}`, 'PATCH', { kind: 'blog', published: true })).status, 403);
    assert.equal((await request(admin.cookie, '/admin/articles', 'POST', { ...validBlog, slug: liveStory.slug, published: true })).status, 403);
    const adminMcp = await mcpClient(admin.cookie, 'admin-kind');
    const mcpConvert = await adminMcp.callTool({
      name: 'admin_save_article', arguments: { ...validBlog, slug: liveStory.slug, published: true },
    });
    assert.equal(mcpConvert.isError, true);
    assert.deepEqual(await db.article.findUnique({ where: { id: liveStory.id } }), liveStory);

    // Cannot convert another author's draft story into a blog.
    assert.equal((await request(admin.cookie, `/admin/articles/${otherDraftStory.id}`, 'PATCH', { kind: 'blog', published: false })).status, 403);
    assert.deepEqual(await db.article.findUnique({ where: { id: otherDraftStory.id } }), otherDraftStory);

    // Unpublishing own story while converting to an unpublished blog is allowed and stays private.
    const converted = await request(admin.cookie, `/admin/articles/${liveStory.id}`, 'PATCH', { kind: 'blog', published: false });
    assert.equal(converted.status, 200);
    const after = await db.article.findUniqueOrThrow({ where: { id: liveStory.id } });
    assert.equal(after.kind, 'blog');
    assert.equal(after.published, false);
    assert.equal(after.contentVersion, 1);
    assert.equal((await request('', '/hub/articles/live-story')).status, 404);
  });

  await t.test('staff metadata controls and unpublishing work without altering body or copying proposals', async () => {
    const legacyHtml = '<b>Legacy raw HTML body</b>\nLine two';
    const legacyBlog = await db.article.create({ data: {
      title: 'Legacy post', summary: 'Grandfathered article summary.', body: legacyHtml,
      slug: 'legacy-blog', kind: 'blog', authorId: author.id, published: true,
      publishedAt: new Date('2025-12-01'), contentVersion: 3, featured: false, premium: false, audioUrl: '',
    } });
    const pendingProposal = await db.blogSubmission.create({ data: {
      authorId: author.id, articleId: legacyBlog.id, baseVersion: 3, status: 'pending',
      submittedAt: new Date(), revision: 1,
      title: 'Replacement title', summary: 'Replacement summary text.', body: '## Replacement Markdown',
    } });

    // Editor (articles.update, without articles.moderate) can toggle featured, premium and audioUrl on a member/legacy blog.
    const flagged = await request(editor.cookie, `/admin/articles/${legacyBlog.id}`, 'PATCH', {
      featured: true, premium: true, audioUrl: 'https://example.org/legacy.mp3',
    });
    assert.equal(flagged.status, 200);
    const afterFlags = await db.article.findUniqueOrThrow({ where: { id: legacyBlog.id } });
    assert.equal(afterFlags.body, legacyHtml);
    assert.equal(afterFlags.title, legacyBlog.title);
    assert.equal(afterFlags.featured, true);
    assert.equal(afterFlags.premium, true);
    assert.equal(afterFlags.audioUrl, 'https://example.org/legacy.mp3');
    assert.equal(afterFlags.contentVersion, 3);
    assert.equal((await db.blogSubmission.findUniqueOrThrow({ where: { id: pendingProposal.id } })).status, 'pending');

    // Unpublishing removes public access and invalidates pending review without editing body.
    const unpublished = await request(editor.cookie, `/admin/articles/${legacyBlog.id}`, 'PATCH', { published: false });
    assert.equal(unpublished.status, 200);
    const afterUnpublish = await db.article.findUniqueOrThrow({ where: { id: legacyBlog.id } });
    assert.equal(afterUnpublish.published, false);
    assert.equal(afterUnpublish.body, legacyHtml);
    assert.equal(afterUnpublish.contentVersion, 4);
    assert.equal((await request('', '/hub/articles/legacy-blog')).status, 404);
    assert.equal(
      (await request(admin.cookie, `/admin/blog-submissions/${pendingProposal.id}/review`, 'POST', {
        decision: 'approve', revision: 1,
      })).status,
      409,
    );
  });

  await t.test('direct reads, Plus locks, digests and non-blog articles respect visibility and permissions', async () => {
    const plusBlog = await db.article.create({ data: {
      ...validBlog, slug: 'plus-only-blog', authorId: author.id, published: true,
      publishedAt: new Date('2026-03-01'), premium: true, audioUrl: 'https://example.org/plus.mp3',
    } });
    const privateBlog = await db.article.create({ data: {
      ...validBlog, slug: 'private-unpublished', title: 'Secret Draft Title',
      authorId: author.id, published: false,
    } });
    await db.blogSubmission.create({ data: {
      authorId: author.id, status: 'pending', submittedAt: new Date(),
      title: 'Secret Pending Title', summary: 'Pending summary.', body: 'Secret pending body.',
      proposedSlug: 'secret-pending',
    } });

    // Direct read: unpublished blog returns 404 even to its own non-admin author.
    for (const cookie of ['', reader.cookie, author.cookie]) {
      assert.equal((await request(cookie, `/hub/articles/${privateBlog.slug}`)).status, 404);
      assert.equal((await request(cookie, '/hub/articles/secret-pending')).status, 404);
    }
    assert.equal((await request(editor.cookie, `/hub/articles/${privateBlog.slug}`)).status, 200);

    // Plus lock: guest, non-subscriber, cancelled and expired subscriptions stay locked; active and trial unlock.
    for (const cookie of ['', reader.cookie, author.cookie]) {
      const locked = await (await request(cookie, `/hub/articles/${plusBlog.slug}`)).json();
      assert.equal(locked.locked, true);
      assert.equal(locked.body, '');
      assert.equal(locked.audioUrl, '');
    }
    // Grant active Plus subscription via admin endpoint.
    assert.equal(
      (await request(superAdmin.cookie, '/admin/subscriptions', 'POST', {
        userId: reader.id, status: 'active', days: 30,
      })).status,
      201,
    );
    const activeOpen = await (await request(reader.cookie, `/hub/articles/${plusBlog.slug}`)).json();
    assert.equal(activeOpen.locked, false);
    assert.equal(activeOpen.body, validBlog.body);
    assert.equal(activeOpen.audioUrl, plusBlog.audioUrl);

    // Expired or cancelled subscription locks again.
    await db.subscription.update({
      where: { userId: reader.id },
      data: { status: 'active', expiresAt: new Date(Date.now() - 60_000) },
    });
    assert.equal((await (await request(reader.cookie, `/hub/articles/${plusBlog.slug}`)).json()).locked, true);
    await db.subscription.update({
      where: { userId: reader.id },
      data: { status: 'cancelled', expiresAt: new Date(Date.now() + 86400_000) },
    });
    assert.equal((await (await request(reader.cookie, `/hub/articles/${plusBlog.slug}`)).json()).locked, true);

    // Non-blog articles keep full create, patch, kind switch and publish behavior for editor.
    const storyRes = await request(editor.cookie, '/admin/articles', 'POST', {
      slug: 'non-blog-story', kind: 'story', title: 'Founder Story',
      summary: 'A founder story that publishes directly.', body: '<b>Story text</b>', published: true,
    });
    assert.equal(storyRes.status, 201);
    const story = await storyRes.json();
    assert.equal(
      (await request(editor.cookie, `/admin/articles/${story.id}`, 'PATCH', {
        kind: 'guide', title: 'Founder Guide', body: 'Updated guide text', published: true,
      })).status,
      200,
    );
    assert.equal(
      (await request(editor.cookie, '/hub/admin/articles', 'POST', {
        slug: 'non-blog-idea', kind: 'idea', title: 'Idea Report',
        summary: 'Legacy hub idea report publishing.', body: 'Plain idea body', published: true,
      })).status,
      201,
    );

    // Public list omits bodies, audio, unpublished articles and private submissions.
    const publicList = await (await request('', '/hub/articles')).json();
    assert.ok(publicList.some((item: { slug: string }) => item.slug === plusBlog.slug));
    assert.ok(publicList.some((item: { slug: string }) => item.slug === 'non-blog-story'));
    assert.ok(!publicList.some((item: { slug: string }) => item.slug === privateBlog.slug));
    assert.ok(publicList.every((item: Record<string, unknown>) => !('body' in item) && !('audioUrl' in item)));

    // Both newsletter digest endpoints exclude unpublished/pending drafts, hide Plus bodies and use canonical paths.
    for (const [path, payload] of [
      ['/hub/admin/newsletter', undefined],
      ['/admin/newsletter/issues', { mode: 'digest' }],
    ] as const) {
      const digestRes = await request(editor.cookie, path, 'POST', payload);
      assert.equal(digestRes.status, 201);
      const digest = await digestRes.json();
      assert.match(digest.body, /\/blog\/plus-only-blog/);
      assert.match(digest.body, /\/stories\/non-blog-story/);
      assert.doesNotMatch(digest.body, /Secret Draft Title|private-unpublished|Secret Pending Title|secret-pending|می‌نویسم/);
    }
  });
});

test('Own live blog PATCH and concurrent kind-change validation stay enforced', { timeout: 120000 }, async t => {
  process.env.NODE_ENV = 'test';
  process.env.COMMUNITY_ADMIN_HANDLES = '';
  const { app, base } = await startTestApp(t);
  const db = app.get(Database);
  app.get(IntegrationsService).onModuleDestroy();

  const adminUser = await db.user.create({ data: {
    name: 'own-admin', handle: 'own-admin', email: 'own-admin@example.test',
    userRoles: { create: { role: { connect: { key: 'admin' } } } },
  } });
  const token = newToken();
  await db.session.create({ data: {
    userId: adminUser.id, tokenHash: tokenHash(token), expiresAt: new Date(Date.now() + 120000),
  } });
  const cookie = sessionCookie + '=' + token;
  const req = (path: string, method: string, data: unknown) => fetch(base + path, {
    method,
    headers: { Host: 'localhost:3000', 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify(data),
  });

  const baseFields = {
    title: 'Admin own live blog', summary: 'An approved blog owned by an admin.',
    body: '## گزارش\n\nمتن تاییدشده', kind: 'blog',
  };
  const ownLive = await db.article.create({ data: {
    ...baseFields, slug: 'admin-own-live', authorId: adminUser.id,
    published: true, publishedAt: new Date('2026-03-01'), contentVersion: 2,
  } });

  for (const payload of [
    { body: '## Direct edit' },
    { title: 'Direct title edit' },
    { published: true, featured: true },
    { kind: 'story' },
  ]) {
    assert.equal((await req(`/admin/articles/${ownLive.id}`, 'PATCH', payload)).status, 403);
  }
  assert.equal(
    (await req('/admin/articles', 'POST', { ...baseFields, slug: ownLive.slug, kind: 'story', published: true })).status,
    403,
  );
  assert.deepEqual(await db.article.findUnique({ where: { id: ownLive.id } }), ownLive);

  // Staff-only flag update succeeds without bumping contentVersion; unpublishing while converting kind succeeds.
  assert.equal((await req(`/admin/articles/${ownLive.id}`, 'PATCH', { featured: true })).status, 200);
  assert.equal((await db.article.findUniqueOrThrow({ where: { id: ownLive.id } })).contentVersion, 2);
  assert.equal((await req(`/admin/articles/${ownLive.id}`, 'PATCH', { kind: 'story', published: false })).status, 200);
  const converted = await db.article.findUniqueOrThrow({ where: { id: ownLive.id } });
  assert.equal(converted.kind, 'story');
  assert.equal(converted.published, false);

  // Concurrent raw HTML body edit and story->blog kind switch can never store raw HTML in a blog.
  const racing = await db.article.create({ data: {
    ...baseFields, slug: 'racing-story', kind: 'story', body: 'Safe story',
    authorId: adminUser.id, published: false,
  } });
  const [bodyEdit, kindSwitch] = await Promise.all([
    req(`/admin/articles/${racing.id}`, 'PATCH', { body: '<script>xss</script>' }),
    req(`/admin/articles/${racing.id}`, 'PATCH', { kind: 'blog' }),
  ]);
  assert.ok([200, 400, 409].includes(bodyEdit.status));
  assert.ok([200, 400, 409].includes(kindSwitch.status));
  const final = await db.article.findUniqueOrThrow({ where: { id: racing.id } });
  assert.ok(!(final.kind === 'blog' && final.body.includes('<script>')), 'raw HTML must never persist in a blog');
});
