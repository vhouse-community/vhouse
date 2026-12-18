import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Database } from '../src/database';
import type { BlogSubmission } from '../src/generated/prisma/client';
import { newToken, sessionCookie, tokenHash } from '../src/identity';
import { IntegrationsService } from '../src/integrations';
import { startTestApp } from './test-app';

test('Blog review decisions', { timeout: 120000 }, async t => {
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

  async function account(handle: string, key: string) {
    const user = await db.user.create({ data: {
      name: handle, handle, email: handle + '@example.test',
      userRoles: { create: { role: { connect: { key } } } },
    } });
    const token = newToken();
    await db.session.create({ data: {
      userId: user.id, tokenHash: tokenHash(token), expiresAt: new Date(Date.now() + 120000),
    } });
    return { id: user.id, cookie: sessionCookie + '=' + token };
  }
  const author = await account('writer', 'member');
  const admin = await account('reviewer', 'admin');
  const second = await account('second', 'super_admin');
  const editor = await account('editor-test', 'editor');
  const content = { title: 'گزارش امروز', summary: 'A fictional release', body: '## گزارش\n\nمی‌نویسم **سلام**\nخط دوم' };
  const pending = (changes: Partial<BlogSubmission> = {}) => db.blogSubmission.create({ data: {
    ...content, authorId: author.id, status: 'pending', submittedAt: new Date(), revision: 3, ...changes,
  } });
  const article = (slug: string) => db.article.create({ data: {
    ...content, slug, kind: 'blog', authorId: author.id, body: 'Current version', contentVersion: 4,
    published: true, publishedAt: new Date('2026-01-01'), featured: true, premium: true,
    audioUrl: 'https://example.org/audio.mp3',
  } });
  function request(cookie: string, path: string, method = 'GET', data?: object) {
    return fetch(base + path, {
      method, headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify(data),
    });
  }
  const path = (id: string) => '/admin/blog-submissions/' + id;
  const approve = { decision: 'approve', revision: 3 };
  const reject = { decision: 'reject', revision: 3, reason: 'Explain the example' };
  const review = (id: string, input: object = approve, actor = admin) =>
    request(actor.cookie, path(id) + '/review', 'POST', input);
  const stored = (id: string) => db.blogSubmission.findUniqueOrThrow({ where: { id } });
  const current = (id: string) => db.article.findUniqueOrThrow({ where: { id } });

  await t.test('only current reviewers can inspect or decide and cannot replace submitted fields', async () => {
    const draft = await pending();
    for (const [actor, status] of [[{ id: '', cookie: '' }, 401], [author, 403], [editor, 403]] as const) {
      assert.equal((await request(actor.cookie, path(draft.id))).status, status);
      assert.equal((await review(draft.id, approve, actor)).status, status);
    }
    const detail = await request(admin.cookie, path(draft.id));
    assert.equal(detail.status, 200);
    const view = await detail.json();
    assert.equal(view.body, draft.body);
    assert.equal(view.revision, 3);
    assert.equal(view.author.handle, 'writer');
    assert.ok(!('email' in view.author));
    for (const input of [{ decision: 'approve' }, { ...approve, body: 'replacement' },
      { ...approve, reviewerId: author.id }, { ...approve, articleId: 'target' }, { decision: 'other', revision: 3 }]) {
      assert.equal((await review(draft.id, input)).status, 400);
    }
    assert.equal((await review(draft.id, { ...approve, revision: 2 })).status, 409);
    assert.deepEqual(await stored(draft.id), draft);
  });

  await t.test('approval publishes once with the writer, exact Markdown, first publication date and audit record', async () => {
    const draft = await pending();
    const response = await review(draft.id);
    assert.equal(response.status, 200);
    const result = await response.json();
    const snapshot = await stored(draft.id);
    assert.equal(result.status, 'approved');
    assert.equal(result.articleId, snapshot.articleId);
    assert.equal(snapshot.reviewerId, admin.id);
    assert.equal(snapshot.revision, 3);
    assert.ok(snapshot.decidedAt);
    const live = await current(result.articleId);
    assert.equal(live.published, true);
    assert.deepEqual(live.publishedAt, snapshot.decidedAt);
    assert.equal(live.authorId, author.id);
    assert.equal(live.body, content.body);
    assert.match(live.slug, /^[a-z0-9-]{2,100}$/);
    assert.ok(live.slug.endsWith(draft.id.slice(-8)));
    const publicPost = await (await request('', '/hub/articles/' + live.slug)).json();
    assert.equal(publicPost.body, content.body);
    assert.ok(!('reviewerId' in publicPost) && !('submissions' in publicPost));
    assert.deepEqual(await (await review(draft.id)).json(), result);
    assert.equal((await review(draft.id, reject)).status, 409);
    assert.equal((await review(draft.id, approve, second)).status, 409);
    assert.equal(await db.article.count(), 1);
    assert.equal(await db.integrationDelivery.count({ where: { entityId: live.id } }), 1);
    assert.deepEqual(await stored(draft.id), snapshot);
  });

  await t.test('a proposed slug cannot take over another article', async () => {
    const existing = await article('reserved');
    const draft = await pending({ authorId: second.id, proposedSlug: existing.slug });
    const result = await review(draft.id, approve, second);
    assert.equal(result.status, 200);
    const published = await current((await result.json()).articleId);
    assert.notEqual(published.slug, existing.slug);
    assert.equal(published.authorId, second.id);
    assert.equal((await stored(draft.id)).reviewerId, second.id);
    assert.deepEqual(await current(existing.id), existing);
  });

  await t.test('a rejection requires private feedback and never replaces a live article', async () => {
    const live = await article('rejection');
    const draft = await pending({ articleId: live.id, baseVersion: 4 });
    assert.equal((await review(draft.id, { ...reject, reason: ' ' })).status, 400);
    assert.equal((await review(draft.id, { revision: 3, decision: 'reject' })).status, 400);
    const result = await review(draft.id, reject);
    assert.equal(result.status, 200);
    assert.deepEqual(await (await review(draft.id, reject)).json(), await result.json());
    assert.equal((await review(draft.id, { ...reject, reason: 'Changed reason' })).status, 409);
    const decision = await stored(draft.id);
    assert.equal(decision.status, 'rejected');
    assert.equal(decision.reviewerId, admin.id);
    assert.equal(decision.decisionReason, reject.reason);
    const feedback = await request(author.cookie, '/me/blogs/' + draft.id);
    assert.equal((await feedback.json()).decisionReason, reject.reason);
    assert.doesNotMatch(await (await request('', '/hub/articles/rejection')).text(), /Explain the example/);
    assert.deepEqual(await current(live.id), live);
  });

  await t.test('an edit retains the permalink, attribution, staff settings and publication date', async () => {
    const live = await article('stable');
    const edit = { articleId: live.id, baseVersion: 4, proposedSlug: 'different' };
    const draft = await pending(edit);
    const stale = await pending(edit);
    const detail = await (await request(admin.cookie, path(draft.id))).json();
    assert.equal(detail.article.body, live.body);
    assert.equal((await review(draft.id)).status, 200);
    const updated = await current(live.id);
    assert.deepEqual(updated, { ...live, ...content, updatedAt: updated.updatedAt, contentVersion: 5 });
    assert.equal(await db.integrationDelivery.count({ where: { entityId: live.id } }), 0);
    assert.equal((await review(stale.id)).status, 409);
    assert.deepEqual(await stored(stale.id), stale);
    assert.deepEqual(await current(live.id), updated);
  });

  await t.test('withdrawal and unpublishing invalidate outstanding decisions and retries never republish', async () => {
    const draft = await pending();
    assert.equal((await request(author.cookie, '/me/blogs/' + draft.id + '/withdraw', 'POST', { revision: 3 })).status, 200);
    assert.equal((await review(draft.id)).status, 409);
    const live = await article('unpublish');
    const first = await pending({ articleId: live.id, baseVersion: 4 });
    assert.equal((await review(first.id)).status, 200);
    const next = await pending({ articleId: live.id, baseVersion: 5 });
    assert.equal((await request(admin.cookie, '/admin/articles/' + live.id, 'PATCH', { published: false })).status, 200);
    assert.equal((await review(next.id)).status, 409);
    assert.equal((await review(first.id)).status, 200);
    const unpublished = await current(live.id);
    assert.equal(unpublished.published, false);
    assert.equal(unpublished.contentVersion, 6);
    assert.equal((await request('', '/hub/articles/' + live.slug)).status, 404);
    assert.equal((await stored(first.id)).status, 'approved');
  });

  await t.test('invalid stored content, missing projects and mismatched targets roll back the claim', async () => {
    const target = await article('mismatch');
    const count = await db.article.count();
    for (const changes of [{ body: '<script>private-value</script>' }, { summary: '' }, { projectSlug: 'gone' }]) {
      const draft = await pending(changes);
      const invalid = await review(draft.id);
      assert.equal(invalid.status, 400);
      assert.doesNotMatch(await invalid.text(), /private-value/);
      assert.deepEqual(await stored(draft.id), draft);
    }
    const wrongAuthor = await pending({ authorId: second.id, articleId: target.id, baseVersion: 4 });
    assert.equal((await review(wrongAuthor.id)).status, 409);
    await db.article.update({ where: { id: target.id }, data: { kind: 'story' } });
    const wrongKind = await pending({ articleId: target.id, baseVersion: 4 });
    assert.equal((await review(wrongKind.id)).status, 409);
    assert.deepEqual(await stored(wrongKind.id), wrongKind);
    assert.equal(await db.article.count(), count);
  });

  await t.test('replacing or unpublishing a blog by slug invalidates the old review', async () => {
    for (const route of ['/hub/admin/articles', '/admin/articles']) {
      const slug = route.startsWith('/hub') ? 'legacy' : 'direct';
      const post = { ...content, kind: 'blog', published: true, slug };
      assert.equal((await request(admin.cookie, route, 'POST', post)).status, 403);
      const live = await db.article.create({ data: {
        ...content, kind: 'blog', slug, authorId: admin.id,
        published: route.startsWith('/hub'), publishedAt: route.startsWith('/hub') ? new Date() : null,
        contentVersion: 1,
      } });
      const draft = await pending({ authorId: admin.id, articleId: live.id, baseVersion: live.contentVersion });
      const changes = route.startsWith('/hub') ? { published: false } : { published: false, body: 'Replaced elsewhere' };
      assert.equal((await request(admin.cookie, route, 'POST', { ...post, ...changes })).status, 201);
      assert.equal((await review(draft.id)).status, 409);
      assert.deepEqual(await stored(draft.id), draft);
    }
  });

  await t.test('revoking review authority also blocks an open session', async () => {
    const revoked = await account('revoked', 'admin');
    const draft = await pending();
    assert.equal((await request(revoked.cookie, path(draft.id))).status, 200);
    await db.userRole.deleteMany({ where: { userId: revoked.id } });
    assert.equal((await review(draft.id, approve, revoked)).status, 403);
    assert.deepEqual(await stored(draft.id), draft);
  });

  await t.test('competing reviewers have a single winner and matching concurrent retries converge', async () => {
    const draft = await pending();
    const before = await db.article.count();
    const replies = await Promise.all([review(draft.id), review(draft.id, reject, second)]);
    assert.deepEqual(replies.map(r => r.status).sort(), [200, 409]);
    assert.equal((await stored(draft.id)).status, replies[0].ok ? 'approved' : 'rejected');
    const retry = await pending();
    const results = await Promise.all([review(retry.id), review(retry.id)]);
    assert.deepEqual(results.map(r => r.status), [200, 200]);
    assert.deepEqual(await results[0].json(), await results[1].json());
    assert.equal(await db.article.count(), before + (replies[0].ok ? 2 : 1));
  });

  await t.test('queue supports approved and rejected status filters and detail inspection without exposing drafts', async () => {
    const privateDraft = await db.blogSubmission.create({ data: {
      ...content, authorId: author.id, status: 'draft', revision: 1,
    } });
    const approvedDraft = await pending({ title: 'Approved item' });
    const rejectedDraft = await pending({ title: 'Rejected item' });
    assert.equal((await review(approvedDraft.id, approve, admin)).status, 200);
    assert.equal((await review(rejectedDraft.id, reject, second)).status, 200);

    // Private drafts are never listable or inspectable by reviewers.
    assert.equal((await request(admin.cookie, '/admin/blog-submissions?status=draft')).status, 400);
    assert.equal((await request(admin.cookie, '/admin/blog-submissions?status=invalid')).status, 400);
    assert.equal((await request(admin.cookie, path(privateDraft.id))).status, 404);

    // Approved and rejected lists are paginated, omit body and private decisionReason, and include reviewer metadata.
    const approvedList = await request(admin.cookie, '/admin/blog-submissions?status=approved&limit=10');
    assert.equal(approvedList.status, 200);
    const approvedJson = await approvedList.json();
    const approvedRow = approvedJson.data.find((row: { id: string }) => row.id === approvedDraft.id);
    assert.ok(approvedRow);
    assert.equal(approvedRow.status, 'approved');
    assert.equal(approvedRow.reviewer?.handle, 'reviewer');
    assert.ok(approvedRow.decidedAt);
    assert.ok(!('body' in approvedRow) && !('decisionReason' in approvedRow));

    const rejectedList = await request(admin.cookie, '/admin/blog-submissions?status=rejected&limit=10');
    assert.equal(rejectedList.status, 200);
    const rejectedJson = await rejectedList.json();
    const rejectedRow = rejectedJson.data.find((row: { id: string }) => row.id === rejectedDraft.id);
    assert.ok(rejectedRow);
    assert.equal(rejectedRow.status, 'rejected');
    assert.equal(rejectedRow.reviewer?.handle, 'second');
    assert.ok(rejectedRow.decidedAt);
    assert.ok(!('body' in rejectedRow) && !('decisionReason' in rejectedRow));

    // Detail endpoint allows inspecting decided snapshots with reviewer and private rejection reason.
    const rejectedDetail = await request(admin.cookie, path(rejectedDraft.id));
    assert.equal(rejectedDetail.status, 200);
    const detailJson = await rejectedDetail.json();
    assert.equal(detailJson.status, 'rejected');
    assert.equal(detailJson.decisionReason, reject.reason);
    assert.equal(detailJson.reviewer?.handle, 'second');
    assert.equal(detailJson.body, content.body);
  });
});
