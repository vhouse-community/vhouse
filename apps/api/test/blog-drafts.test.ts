import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createApp } from '../src/app';
import { Database } from '../src/database';
import { registerAccount, verificationMailbox } from './auth-helpers';

test('Member blog drafts', { timeout: 120000 }, async t => {
  const dir = await mkdtemp(join(tmpdir(), 'vhouse-drafts-'));
  const file = join(dir, 'drafts.db');
  process.env.NODE_ENV = 'test';
  process.env.COMMUNITY_ADMIN_HANDLES = '';
  process.env.DATABASE_URL = 'file:' + file;
  await writeFile(file, '');
  execFileSync(process.execPath, [require.resolve('prisma/build/index.js'), 'db', 'push'], { stdio: 'pipe' });

  const app = await createApp(false);
  t.after(async () => {
    await app.close();
    await rm(dir, { recursive: true, force: true });
  });
  await app.listen(0, '127.0.0.1');
  const base = await app.getUrl();
  const db = app.get(Database);
  const mailbox = verificationMailbox(t);
  const blogs = '/me/blogs';

  function request(cookie: string, path = blogs, method = 'GET', data?: object) {
    return fetch(base + path, {
      method, headers: { Cookie: cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
  }
  async function register(handle: string) {
    const cookie = await registerAccount(mailbox, (path, data) => request('', path, 'POST', data), {
      handle, name: handle, email: handle + '@example.test', password: 'test-password-123',
    });
    const user = await db.user.findUniqueOrThrow({ where: { handle } });
    return { id: user.id, cookie };
  }
  const owner = await register('draft-owner');
  const other = await register('other-writer');
  const create = (data: object) => request(owner.cookie, blogs, 'POST', data);
  const save = (id: string, data: object) => request(owner.cookie, blogs + '/' + id, 'PATCH', data);
  const body = '## گزارش\n\nمی‌نویسم **سلام**\nخط دوم  \n[Source](https://example.org)';
  const content = { title: 'گزارش', summary: 'A private draft', body };
  const live = await db.article.create({ data: {
    ...content, authorId: owner.id, slug: 'live-blog', kind: 'blog', published: true, contentVersion: 3,
    featured: true, premium: true, audioUrl: 'https://example.org/audio.mp3',
  } });

  await t.test('guests need a session for every draft operation', async () => {
    for (const method of ['GET', 'POST', 'PATCH']) {
      const path = method === 'PATCH' ? blogs + '/unknown' : blogs;
      assert.equal((await request('', path, method)).status, 401);
    }
    assert.equal((await request('', blogs + '/unknown')).status, 401);
  });

  await t.test('blank drafts stay private and partial saves preserve bilingual source', async () => {
    const created = await create({});
    assert.equal(created.status, 201);
    const draft = await created.json();
    assert.equal(draft.status, 'draft');
    assert.equal(draft.revision, 1);
    assert.equal(draft.body, '');
    const path = blogs + '/' + draft.id;
    assert.equal((await request(other.cookie, path)).status, 404);
    assert.equal((await request(other.cookie, path, 'PATCH', { revision: 1, body })).status, 404);
    const saved = await save(draft.id, { revision: 1, ...content, proposedSlug: 'private-blog' });
    assert.equal(saved.status, 200);
    assert.equal((await saved.json()).revision, 2);
    assert.equal((await save(draft.id, { revision: 2, title: 'ویرایش' })).status, 200);
    const reopened = await (await request(owner.cookie, path)).json();
    assert.equal(reopened.body, body);
    assert.equal(reopened.title, 'ویرایش');
    assert.equal(reopened.revision, 3);
    const list = await (await request(owner.cookie)).json();
    assert.deepEqual(list.items.map((item: { id: string }) => item.id), [draft.id]);
    assert.ok(!('body' in list.items[0]));
    assert.equal(list.articles[0].id, live.id);
    assert.deepEqual(await (await request(other.cookie)).json(), { items: [], articles: [] });
    assert.equal((await request('', '/hub/articles/private-blog')).status, 404);
    assert.doesNotMatch(await (await request('', '/hub/articles')).text(), /private-blog|ویرایش/);
  });

  await t.test('only editable fields are accepted and invalid saves leave the revision intact', async () => {
    const draft = await db.blogSubmission.create({ data: { authorId: owner.id, ...content } });
    for (const fields of [
      { authorId: other.id }, { reviewerId: owner.id, decisionReason: 'approved' }, { status: 'pending' },
      { published: true }, { featured: true, premium: true, audioUrl: live.audioUrl },
      { kind: 'story', slug: live.slug }, { baseVersion: 1 }, { unexpected: true },
    ]) {
      assert.equal((await create({ ...content, ...fields })).status, 400);
    }
    for (const fields of [
      { title: 'x' }, { summary: 'short' }, { body: 'x' }, { body: 'a'.repeat(12001) },
      { body: '<iframe>private-value</iframe>' }, { body: '[private-value](javascript:example)' },
      { title: 'private-value\u0000test' }, { body: 'private-value\u0000test' },
      { proposedSlug: '../bad' }, { projectSlug: 'missing' }, { articleId: live.id },
      { published: true, body: 'replacement' }, { authorId: other.id }, {},
    ]) {
      const response = await save(draft.id, { revision: 1, ...fields });
      assert.equal(response.status, 400);
      assert.doesNotMatch(await response.text(), /private-value/);
    }
    assert.equal((await create({ body: '<script>private-value</script>' })).status, 400);
    assert.equal((await create({ projectSlug: 'missing' })).status, 400);
    assert.equal((await save(draft.id, { title: 'No revision' })).status, 400);
    assert.deepEqual(await db.blogSubmission.findUnique({ where: { id: draft.id } }), draft);
    await db.project.create({ data: {
      makerId: owner.id, slug: 'example', name: 'Example', tagline: 'Example project', description: 'Test',
      category: 'dev', stage: 'beta', website: 'https://example.org', art: 'blue', tags: [],
    } });
    const saved = await save(draft.id, { revision: 1, projectSlug: 'example', title: ' ', body: '' });
    assert.equal(saved.status, 200);
    assert.equal((await saved.json()).projectSlug, 'example');
  });

  await t.test('only one concurrent save can claim a draft revision', async () => {
    const draft = await db.blogSubmission.create({ data: { authorId: owner.id } });
    const writes = await Promise.all(['first', 'second'].map(title => save(draft.id, { revision: 1, title })));
    assert.deepEqual(writes.map(r => r.status).sort(), [200, 409]);
    const winner = await writes.find(r => r.ok)!.json();
    assert.equal((await save(draft.id, { revision: 1, title: 'stale' })).status, 409);
    const current = await db.blogSubmission.findUniqueOrThrow({ where: { id: draft.id } });
    assert.equal(current.revision, 2);
    assert.equal(current.title, winner.title);
  });

  await t.test('a proposed slug never targets another author’s article', async () => {
    const response = await request(other.cookie, blogs, 'POST', { ...content, proposedSlug: live.slug });
    assert.equal(response.status, 201);
    assert.equal((await response.json()).articleId, null);
    assert.equal((await request(other.cookie, blogs, 'POST', { articleId: live.id })).status, 404);
    assert.deepEqual(await db.article.findUnique({ where: { id: live.id } }), live);
  });

  await t.test('revisions reuse a private copy and never change the current publication', async () => {
    const source = { articleId: live.id };
    assert.equal((await create({ ...source, body: 'replace' })).status, 400);
    const created = await create(source);
    assert.equal(created.status, 201);
    const draft = await created.json();
    assert.equal(draft.body, body);
    assert.equal(draft.liveSlug, live.slug);
    assert.equal(draft.audioUrl, live.audioUrl);
    assert.deepEqual(draft.author, { name: 'draft-owner' });
    assert.equal(draft.baseVersion, 3);
    assert.equal((await save(draft.id, { revision: 1, body: 'Private changes' })).status, 200);
    const reopened = await (await create(source)).json();
    assert.equal(reopened.id, draft.id);
    assert.equal(reopened.body, 'Private changes');
    assert.deepEqual(await db.article.findUnique({ where: { id: live.id } }), live);
    await db.article.update({ where: { id: live.id }, data: { contentVersion: 4 } });
    assert.equal((await save(draft.id, { revision: 2, title: 'outdated' })).status, 409);
    const fresh = await create(source);
    assert.equal(fresh.status, 201);
    const current = await fresh.json();
    assert.notEqual(current.id, draft.id);
    assert.equal(current.baseVersion, 4);
    assert.equal(current.body, live.body);
    assert.equal((await save(current.id, { revision: 1, body: 'Revised again' })).status, 200);
    const previous = await (await request(owner.cookie, blogs + '/' + draft.id)).json();
    assert.equal(previous.body, 'Private changes');
  });

  await t.test('only the owner can inspect and explicitly replace unsupported source for the same article version', async () => {
    const article = await db.article.create({ data: {
      ...content, authorId: owner.id, slug: 'legacy-source', kind: 'blog', published: true,
      body: '<b>Old post</b>', contentVersion: 3,
    } });
    const source = { articleId: article.id };
    const blocked = await create(source);
    assert.equal(blocked.status, 400);
    assert.doesNotMatch(await blocked.text(), /Old post/);
    const path = blogs + '/articles/' + article.id + '/legacy';
    assert.equal((await request(other.cookie, path)).status, 404);
    assert.deepEqual(await (await request(owner.cookie, path)).json(), { body: article.body, contentVersion: 3 });
    const draft = await (await create({ ...source, replaceLegacyVersion: 3 })).json();
    assert.equal(draft.body, '');
    assert.equal(draft.baseVersion, 3);
    assert.equal(draft.liveSlug, article.slug);
    assert.equal((await create({ ...source, replaceLegacyVersion: 2 })).status, 409);
    assert.deepEqual(await db.article.findUnique({ where: { id: article.id } }), article);
  });

  await t.test('owned unpublished blogs can be revised but other article kinds cannot', async () => {
    const article = await db.article.create({ data: { ...content, authorId: owner.id, slug: 'unlisted', kind: 'blog' } });
    const draft = await (await create({ articleId: article.id })).json();
    assert.equal(draft.liveSlug, null);
    assert.equal(draft.articleId, article.id);
    const story = await db.article.create({ data: { ...content, authorId: owner.id, slug: 'story', kind: 'story' } });
    assert.equal((await create({ articleId: story.id })).status, 404);
  });

  await t.test('an owner can clear a deleted project link when copying without changing the article', async () => {
    const article = await db.article.create({ data: {
      ...content, authorId: owner.id, slug: 'old-link', projectSlug: 'deleted-project', kind: 'blog',
    } });
    const source = { articleId: article.id };
    assert.equal((await create(source)).status, 400);
    const cleared = await create({ ...source, projectSlug: '' });
    assert.equal(cleared.status, 201);
    assert.equal((await cleared.json()).projectSlug, '');
    assert.deepEqual(await db.article.findUnique({ where: { id: article.id } }), article);
  });

  await t.test('pending and closed snapshots are immutable and only owners can copy rejections', async () => {
    for (const status of ['pending', 'approved', 'rejected']) {
      const record = await db.blogSubmission.create({ data: {
        ...content, status, authorId: owner.id, revision: 5,
        decisionReason: status === 'rejected' ? 'Private feedback' : null,
      } });
      assert.equal((await save(record.id, { revision: 5, body: 'overwrite' })).status, 409);
      const source = { rejectedSubmissionId: record.id };
      assert.equal((await request(other.cookie, blogs, 'POST', source)).status, 404);
      const copy = await create(source);
      if (status !== 'rejected') {
        assert.equal(copy.status, 409);
        continue;
      }
      assert.equal(copy.status, 201);
      const draft = await copy.json();
      assert.notEqual(draft.id, record.id);
      assert.equal(draft.body, body);
      assert.equal(draft.status, 'draft');
      assert.equal(draft.revision, 1);
      assert.equal(draft.decisionReason, null);
      const original = await (await request(owner.cookie, blogs + '/' + record.id)).json();
      assert.equal(original.decisionReason, record.decisionReason);
      assert.deepEqual(await db.blogSubmission.findUnique({ where: { id: record.id } }), record);
    }
  });
});
