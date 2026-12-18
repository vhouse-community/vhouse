import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Database } from '../src/database';
import { newToken, sessionCookie, tokenHash } from '../src/identity';
import { startTestApp } from './test-app';

test('Private blog submissions', { timeout: 120000 }, async t => {
  process.env.NODE_ENV = 'test';
  process.env.COMMUNITY_ADMIN_HANDLES = '';
  process.env.BLOG_SUBMISSIONS_ENABLED = 'true';
  const { app, base } = await startTestApp(t);
  const db = app.get(Database);

  async function account(handle: string, role: string) {
    const user = await db.user.create({ data: {
      name: handle, handle, email: handle + '@example.test',
      userRoles: { create: { role: { connect: { key: role } } } },
    } });
    const token = newToken();
    await db.session.create({ data: {
      userId: user.id, tokenHash: tokenHash(token), expiresAt: new Date(Date.now() + 120000),
    } });
    return { id: user.id, cookie: sessionCookie + '=' + token };
  }

  const owner = await account('writer-one', 'member');
  const other = await account('writer-two', 'member');
  const reviewer = await account('reviewer', 'admin');
  const editor = await account('editor-test', 'editor');
  const queue = '/admin/blog-submissions';
  const fields = {
    title: 'Private proposal', summary: 'For review only', proposedSlug: 'private-proposal',
    body: '## گزارش\n\nمی‌نویسم **سلام**\n[Source](https://example.org)',
  };
  const drafts = db.blogSubmission;
  const draft = () => drafts.create({ data: { ...fields, authorId: owner.id } });
  const path = (id: string) => '/me/blogs/' + id;
  function request(cookie: string, url: string, method = 'GET', data?: object) {
    return fetch(base + url, {
      method, headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify(data),
    });
  }
  const submit = (id: string, revision = 1) => request(owner.cookie, path(id) + '/submit', 'POST', { revision });
  const withdraw = (id: string, revision = 1) => request(owner.cookie, path(id) + '/withdraw', 'POST', { revision });
  const save = (id: string, revision: number) => request(owner.cookie, path(id), 'PATCH', { revision, body: 'Edited proposal' });

  await t.test('only the owner can submit or withdraw, using just the revision', async () => {
    const { id } = await draft();
    for (const action of ['submit', 'withdraw']) {
      const url = path(id) + '/' + action;
      const send = (cookie: string, data: object) => request(cookie, url, 'POST', data);
      assert.equal((await send('', { revision: 1 })).status, 401);
      assert.equal((await send(other.cookie, { revision: 1 })).status, 404);
      assert.equal((await send(reviewer.cookie, { revision: 1 })).status, 404);
      assert.equal((await send(owner.cookie, {})).status, 400);
      assert.equal((await send(owner.cookie, { revision: 1, body: 'replacement' })).status, 400);
      assert.equal((await send(owner.cookie, { revision: 2 })).status, 409);
      assert.equal((await send(owner.cookie, { revision: 1 })).status, 200);
    }
  });

  await t.test('submission validates stored content and linked projects without modifying invalid drafts', async () => {
    for (const invalid of [
      { title: '  ' }, { summary: '' }, { body: '  ' }, { body: 'x' }, { body: 'x'.repeat(12001) },
      { body: '<script>private-value</script>' }, { body: '[private-value](javascript:example)' },
      { projectSlug: 'deleted' },
    ]) {
      const original = await drafts.create({ data: { ...fields, ...invalid, authorId: owner.id } });
      const response = await submit(original.id);
      assert.equal(response.status, 400);
      assert.doesNotMatch(await response.text(), /private-value/);
      assert.deepEqual(await drafts.findUnique({ where: { id: original.id } }), original);
    }
  });

  await t.test('pending content stays frozen and private through withdrawal and resubmission', async () => {
    const { id } = await draft();
    const submitted = await submit(id);
    assert.equal(submitted.status, 200);
    const pending = await submitted.json();
    assert.equal(pending.status, 'pending');
    assert.equal(pending.revision, 1);
    assert.equal(pending.body, fields.body);
    assert.ok(Date.parse(pending.submittedAt));
    assert.equal((await save(id, 1)).status, 409);
    assert.equal((await submit(id)).status, 409);
    assert.deepEqual(await (await request(owner.cookie, path(id))).json(), pending);
    assert.equal((await request(other.cookie, path(id))).status, 404);
    assert.equal((await request('', '/hub/articles/' + fields.proposedSlug)).status, 404);
    const list = await request('', '/hub/articles');
    assert.deepEqual(await list.json(), []);
    const digest = await request(reviewer.cookie, '/hub/admin/newsletter', 'POST');
    assert.equal(digest.status, 201);
    assert.doesNotMatch((await digest.json()).body, /Private proposal|private-proposal/);
    const withdrawn = await (await withdraw(id)).json();
    assert.equal(withdrawn.status, 'draft');
    assert.equal(withdrawn.revision, 2);
    assert.equal(withdrawn.submittedAt, null);
    assert.equal(withdrawn.body, fields.body);
    assert.equal((await submit(id, 1)).status, 409);
    assert.equal((await save(id, 2)).status, 200);
    assert.equal((await submit(id, 3)).status, 200);
    assert.equal((await withdraw(id, 1)).status, 409);
    const current = await drafts.findUniqueOrThrow({ where: { id } });
    assert.equal(current.revision, 3);
    assert.equal(current.status, 'pending');
    assert.equal(current.body, 'Edited proposal');
    assert.equal((await withdraw(id, 3)).status, 200);
  });

  await t.test('a concurrent edit and submission cannot both claim one revision', async () => {
    const { id } = await draft();
    const [edit, submission] = await Promise.all([save(id, 1), submit(id)]);
    assert.deepEqual([edit.status, submission.status].sort(), [200, 409]);
    const current = await drafts.findUniqueOrThrow({ where: { id } });
    assert.equal(current.status, edit.ok ? 'draft' : 'pending');
    assert.equal(current.revision, edit.ok ? 2 : 1);
    assert.equal(current.body, edit.ok ? 'Edited proposal' : fields.body);
    if (submission.ok) assert.equal((await withdraw(id)).status, 200);
  });

  await t.test('resubmitting a rejected edit preserves the decision and current publication', async () => {
    const article = await db.article.create({ data: {
      authorId: owner.id, title: 'Published article', summary: 'The original', body: 'Public body',
      kind: 'blog', slug: 'original', published: true, contentVersion: 4,
    } });
    const rejected = await drafts.create({ data: {
      ...fields, authorId: owner.id, articleId: article.id, baseVersion: 4, status: 'rejected',
      decisionReason: 'Clarify the example', reviewerId: reviewer.id, decidedAt: new Date(),
    } });
    assert.equal((await submit(rejected.id)).status, 409);
    assert.equal((await withdraw(rejected.id)).status, 409);
    assert.equal((await request(other.cookie, path(rejected.id))).status, 404);
    const original = await (await request(owner.cookie, path(rejected.id))).json();
    assert.equal(original.decisionReason, rejected.decisionReason);
    const copy = await request(owner.cookie, '/me/blogs', 'POST', { rejectedSubmissionId: rejected.id });
    const { id } = await copy.json();
    assert.equal((await save(id, 1)).status, 200);
    const submitted = await (await submit(id, 2)).json();
    assert.equal(submitted.liveSlug, article.slug);
    assert.equal(submitted.decisionReason, null);
    assert.equal(submitted.status, 'pending');
    const pending = await (await request(reviewer.cookie, queue)).json();
    assert.equal(pending.meta.total, 1);
    assert.equal(pending.data[0].id, id);
    assert.equal(pending.data[0].revision, 2);
    assert.equal(pending.data[0].liveSlug, article.slug);
    assert.doesNotMatch(JSON.stringify(pending), /Clarify the example|Edited proposal/);
    assert.equal((await (await request('', '/hub/articles/original')).json()).body, article.body);
    assert.deepEqual(await db.article.findUnique({ where: { id: article.id } }), article);
    assert.deepEqual(await drafts.findUnique({ where: { id: rejected.id } }), rejected);
    await db.article.update({ where: { id: article.id }, data: { contentVersion: 5 } });
    assert.equal((await withdraw(id, 2)).status, 200);
    assert.equal((await submit(id, 3)).status, 409);
  });

  await t.test('the queue is paginated, stable on ties and restricted to current reviewers', async () => {
    const submittedAt = new Date('2026-01-01');
    for (const id of ['b', 'a', 'c']) {
      await drafts.create({ data: {
        ...fields, id, status: 'pending', submittedAt, revision: 5, authorId: other.id,
      } });
    }
    assert.equal((await request('', queue)).status, 401);
    for (const user of [owner, other, editor]) assert.equal((await request(user.cookie, queue)).status, 403);
    assert.equal((await request(reviewer.cookie, queue + '?limit=201')).status, 400);
    const first = await request(reviewer.cookie, queue + '?limit=2');
    assert.equal(first.status, 200);
    const { data, meta } = await first.json();
    assert.deepEqual(meta, { page: 1, limit: 2, total: 3 });
    assert.deepEqual(data.map((row: { id: string }) => row.id), ['a', 'b']);
    assert.equal(data[0].author.handle, 'writer-two');
    assert.equal(data[0].revision, 5);
    assert.equal(data[0].submittedAt, submittedAt.toISOString());
    assert.ok(!('body' in data[0]) && !('decisionReason' in data[0]) && !('email' in data[0].author));
    const second = await (await request(reviewer.cookie, queue + '?limit=2&page=2')).json();
    assert.deepEqual(second.data.map((row: { id: string }) => row.id), ['c']);
    assert.equal((await request(other.cookie, path('b') + '/withdraw', 'POST', { revision: 5 })).status, 200);
    assert.equal((await (await request(reviewer.cookie, queue)).json()).meta.total, 2);
    const revoked = await account('revoked-reviewer', 'admin');
    assert.equal((await request(revoked.cookie, queue)).status, 200);
    await db.userRole.deleteMany({ where: { userId: revoked.id } });
    assert.equal((await request(revoked.cookie, queue)).status, 403);
  });

  await t.test('disabling submissions still permits withdrawal and reviewer access', async () => {
    const { id } = await draft();
    assert.equal((await submit(id)).status, 200);
    delete process.env.BLOG_SUBMISSIONS_ENABLED;
    assert.equal((await withdraw(id)).status, 200);
    assert.equal((await submit(id, 2)).status, 503);
    assert.equal((await request(reviewer.cookie, queue)).status, 200);
  });
});
