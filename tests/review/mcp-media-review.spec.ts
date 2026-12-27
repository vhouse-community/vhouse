import { loginFixture } from './auth';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { connect } from './mcp';

const fromApi = createRequire(resolve('apps/api/package.json'));
const sharp = fromApi('sharp') as typeof import('sharp');

test('MCP project review distinguishes icon from screenshots and allows icon removal', async ({ page, baseURL }) => {
  await loginFixture(page.request, 'review-writer@example.test');
  const maker = await connect(page.request, baseURL!);
  try {
    const icon = await sharp({ create: { width: 64, height: 64, channels: 3, background: '#304050' } }).webp().toBuffer();
    const screenshot = await sharp({ create: { width: 120, height: 80, channels: 3, background: '#705020' } }).jpeg().toBuffer();
    const project = await maker.result('prepare_project', { requestKey: randomUUID(), data: {
      name: 'MCP icon fixture ' + randomUUID().slice(0, 8),
      tagline: 'Fictional product in isolated review tests',
      description: 'A fictional project for verifying the image approval flow.',
      category: 'dev', businessModel: 'subscription', businessCategory: 'developer-tools',
      language: 'en', translations: {
        fa: { name: 'پروژهٔ بازبینی خیالی', tags: ['نمونه'], tagline: 'محصول خیالی برای آزمون بازبینی', description: 'پروژه‌ای خیالی برای بررسی روند تأیید.' },
        ru: { name: 'Вымышленный проект', tags: ['пример'], tagline: 'Вымышленный продукт для проверки', description: 'Вымышленный проект для проверки процесса одобрения.' },
      },
      stage: 'building', tags: ['fixture'], images: [{ data: icon.toString('base64'), kind: 'icon' }],
    } });
    expect(project.imageCount).toBe(1);
    expect(project.screenshotCount).toBe(0);
    expect(project.hasIcon).toBe(true);
    await page.goto('/en' + new URL(project.reviewUrl).pathname);
    const confirm = page.getByRole('button', { name: 'Confirm and apply', exact: true });
    await expect(confirm).toBeDisabled();
    await expect(page.getByText('At least one image is required to publish or update a project.')).toBeVisible();
    await page.getByRole('button', { name: 'Add images' }).click();
    const remove = page.getByRole('button', { name: 'Remove icon' });
    await expect(remove).toBeVisible();
    await remove.click();
    await expect(remove).toHaveCount(0);
    await page.getByLabel('Add images').setInputFiles({ name: 'fixture.jpg', mimeType: 'image/jpeg', buffer: screenshot });
    await expect(page.getByRole('button', { name: 'Remove image 1' })).toBeVisible();
    await page.getByRole('button', { name: 'Save draft changes' }).click();
    await expect(confirm).toBeEnabled();
    const reviewed = await (await page.request.get('/api/agent/drafts/' + project.id)).json();
    expect(reviewed.payload.images).toHaveLength(1);
    expect(reviewed.payload.images[0].kind).not.toBe('icon');
    await confirm.click();
    await expect(page.getByRole('link', { name: 'View result' })).toBeVisible();
  } finally { await maker.close(); }
});

test('MCP profile review previews a photo without printing media bytes and supports replacing/removing', async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await loginFixture(page.request, 'review-reader@example.test');
  const maker = await connect(page.request, baseURL!);
  try {
    const image = await sharp({ create: { width: 64, height: 64, channels: 3, background: '#3453A3' } }).webp().toBuffer();
    const replacement = await sharp({ create: { width: 32, height: 32, channels: 3, background: '#A35334' } }).tiff().toBuffer();
    const raw = image.toString('base64');
    const draft = await maker.result('prepare_profile', { requestKey: randomUUID(), data: { avatar: { data: raw }, bio: 'Fictional avatar review fixture' } });
    await page.goto('/en' + new URL(draft.reviewUrl).pathname);
    const proposed = page.getByRole('img', { name: 'Proposed photo' });
    await expect(proposed).toBeVisible();
    await expect(proposed).toHaveAttribute('src', 'data:image/webp;base64,' + raw);
    expect(await page.locator('main').innerText()).not.toContain(raw);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await page.getByRole('button', { name: 'Edit details' }).click();
    const details = page.getByLabel('Draft details (JSON)');
    expect(await details.inputValue()).not.toContain(raw);
    await details.fill(JSON.stringify({ bio: 'Fictional updated bio' }));
    await page.getByRole('button', { name: 'Save draft changes' }).click();
    await expect(proposed).toHaveAttribute('src', 'data:image/webp;base64,' + raw);
    const current = await (await page.request.get('/api/agent/drafts/' + draft.id)).json();
    expect(current.payload.avatar.data).toBe(raw);
    await page.getByRole('button', { name: 'Edit photo' }).click();
    await page.getByLabel('Change photo', { exact: true }).setInputFiles({ name: 'replacement.tiff', mimeType: 'image/tiff', buffer: replacement });
    await expect(proposed).not.toHaveAttribute('src', 'data:image/webp;base64,' + raw);
    await expect(page.getByRole('button', { name: 'Confirm and apply' })).toBeDisabled();
    await page.getByRole('button', { name: 'Save draft changes' }).click();
    await expect(page.getByRole('button', { name: 'Confirm and apply' })).toBeEnabled();
    const updated = await (await page.request.get('/api/agent/drafts/' + draft.id)).json();
    expect(updated.payload.avatar.data).not.toBe(raw);
    expect(updated.payload.bio).toBe('Fictional updated bio');
    await page.getByRole('button', { name: 'Edit photo' }).click();
    await page.getByRole('button', { name: 'Remove photo' }).click();
    await expect(page.getByText('Confirming removes your profile photo and disables automatic photo import.')).toBeVisible();
    await page.getByRole('button', { name: 'Save draft changes' }).click();
    await expect(page.getByRole('button', { name: 'Confirm and apply' })).toBeEnabled();
    await page.getByRole('button', { name: 'Confirm and apply' }).click();
    await expect(page.getByRole('link', { name: 'View result' })).toBeVisible();
    expect((await maker.result('read_my_profile', {})).avatarMimeType).toBeNull();
  } finally { await maker.close(); }
});
