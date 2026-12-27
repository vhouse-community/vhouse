import { loginFixture } from './auth';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { connect } from './mcp';

const fromApi = createRequire(resolve('apps/api/package.json'));
const sharp = fromApi('sharp') as typeof import('sharp');

async function login(page: Page, email: string) {
  await loginFixture(page.request, email);
}

async function review(page: Page, url: string, expectedDiscussion?: string) {
  await page.goto('/en' + new URL(url).pathname);
  await expect(page.getByRole('heading', { name: 'Review before confirming' })).toBeVisible();
  if (expectedDiscussion) await expect(page.getByText(expectedDiscussion, { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Confirm and apply', exact: true }).click();
  await expect(page.getByRole('link', { name: 'View result', exact: true })).toBeVisible();
}

test('MCP member project and community drafts publish only after browser approval', async ({ page, browser, baseURL, browserName }) => {
  const peer = await browser.newPage({ baseURL });
  await login(page, 'review-writer@example.test');
  await login(peer, 'review-reader@example.test');
  const maker = await connect(page.request, baseURL!);
  const commenter = await connect(peer.request, baseURL!);
  try {
    const name = 'MCP review fixture ' + browserName + ' ' + randomUUID().slice(0, 8);
    const image = (await sharp({ create: { width: 120, height: 80, channels: 3, background: '#304050' } }).jpeg().toBuffer()).toString('base64');
    const project = await maker.result('prepare_project', { requestKey: randomUUID(), data: {
      name, tagline: 'Fictional product in isolated review tests', description: 'A fictional project for verifying the MCP and browser review lifecycle.',
      category: 'dev', businessModel: 'subscription', businessCategory: 'developer-tools', stage: 'building', tags: ['fixture'],
      language: 'en', translations: {
        fa: { name: 'پروژهٔ بازبینی خیالی', tags: ['نمونه'], tagline: 'محصول خیالی برای آزمون بازبینی', description: 'پروژه‌ای خیالی برای بررسی روند تأیید.' },
        ru: { name: 'Вымышленный проект', tags: ['пример'], tagline: 'Вымышленный продукт для проверки', description: 'Вымышленный проект для проверки процесса одобрения.' },
      },
      website: 'https://example.test/', images: [{ data: image, kind: 'cover' }],
    } });
    expect(project.status).toBe('pending');
    expect(project.imageCount).toBe(1);
    expect((await maker.result('search_projects', { query: name })).items).toHaveLength(0);
    // Another member cannot approve a draft that belongs to the maker.
    expect((await peer.request.post('/api/agent/drafts/' + project.id + '/confirm', { data: { revision: project.revision } })).status()).toBe(404);
    await review(page, project.reviewUrl);
    const published = await maker.result('read_draft_status', { draftId: project.id });
    expect(published.status).toBe('published');
    const slug = new URL(published.resultUrl).pathname.split('/').at(-1)!;
    const item = await commenter.result('read_public_project', { slug });
    expect(item.name).toBe(name);
    await expect(await page.request.get(item.images[0].url)).toBeOK();
    const body = 'Fictional feedback about a button in the review fixture.';
    const comment = await commenter.result('prepare_comment', { requestKey: randomUUID(), data: { projectSlug: slug, title: 'Useful feedback', body } });
    expect((await maker.result('read_project_feedback', { projectSlug: slug })).items).toHaveLength(0);
    await review(peer, comment.reviewUrl);
    const feedback = (await maker.result('read_project_feedback', { projectSlug: slug })).items[0];
    expect(feedback.body).toBe(body);
    const replyBody = 'Thanks, we will verify this in the fixture.';
    const reply = await maker.result('prepare_reply', { requestKey: randomUUID(), data: { postId: feedback.id, body: replyBody } });
    expect((await commenter.result('read_discussion', { postId: feedback.id })).items).toHaveLength(0);
    await review(page, reply.reviewUrl, 'Useful feedback');
    expect((await commenter.result('read_discussion', { postId: feedback.id })).items[0].body).toBe(replyBody);
    expect((await maker.result('read_draft_status', { draftId: reply.id })).resultUrl).toMatch(/#replies$/);
  } finally {
    await maker.close();
    await commenter.close();
    await peer.close();
  }
});
