import { expect, test } from '@playwright/test';

test.beforeEach(async ({ context, baseURL }) => {
  await context.addCookies([{ name: 'vhouse-locale', value: 'en', url: baseURL! }]);
});

test('legacy feed redirects to community without losing the update/project selection', async ({ page }) => {
  await page.goto('/feed?tab=updates&project=hamnevesht');
  await expect(page).toHaveURL(/\/community\?tab=updates&project=hamnevesht$/);
  await expect(page.getByRole('combobox', { name: 'Sort posts', exact: true })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Period', exact: true })).toBeVisible();
  await expect(page.getByRole('banner').getByRole('link', { name: 'Community', exact: true })).toHaveAttribute('href', '/en/community');
  await expect(page.locator('a[href="/feed"]')).toHaveCount(0);
});

test('unified community has one composer and refreshes the feed after publishing', async ({ page }) => {
  const login = await page.request.post('/api/auth/login', { data: { email: 'maker@vhouse.local', password: 'VHouse-demo-2026' } });
  expect(login.ok()).toBe(true);
  await page.goto('/community');
  await page.getByRole('button', { name: /Share something with the community/ }).click();
  await expect(page.locator('textarea[name="body"]')).toHaveCount(1);
  const title = `Community merge regression ${Date.now()}`;
  await page.locator('#compose input[name="title"]').fill(title);
  await page.locator('#compose textarea[name="body"]').fill('A discussion published through the single community composer.');
  await page.locator('#compose button[type="submit"]').click();
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: 'Sort posts', exact: true }).click();
  await page.getByRole('option', { name: 'Newest', exact: true }).click();
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
});

test('help bookmarks redirect into the active community help tab', async ({ page }) => {
  await page.goto('/help?project=hamnevesht#compose');
  await expect(page).toHaveURL(/\/community\?tab=help&project=hamnevesht#compose$/);
  await expect(page.getByRole('button', { name: /Help requests/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('combobox', { name: 'Sort posts', exact: true })).toBeVisible();
  await expect(page.locator('a[href="/help"]')).toHaveCount(0);
  await expect(page.locator('a[href="/setups"]')).toHaveCount(0);
});

test('community help includes legacy discussions tagged as help', async ({ page }) => {
  await page.request.post('/api/auth/login', { data: { email: 'maker@vhouse.local', password: 'VHouse-demo-2026' } });
  const created = await page.request.post('/api/posts', { data: { kind: 'discussion', topic: 'help', title: `Legacy help ${Date.now()}`, body: 'A help request from the legacy discussion topic format.' } });
  expect(created.status()).toBe(201);
  const post = await created.json();
  const response = await page.request.get('/api/hub/feed?kind=help');
  expect(response.ok()).toBe(true);
  const feed = await response.json();
  expect(feed.items.some((item: { id: string }) => item.id === post.id)).toBe(true);
  await page.goto('/community?tab=help');
  await expect(page.getByRole('heading', { name: post.title, exact: true })).toBeVisible();
  await page.getByRole('button', { name: /Share something with the community/ }).click();
  await expect(page.locator('textarea[name="body"]')).toHaveCount(1);
});
