import { expect, test } from '@playwright/test';

test.describe('Russian locale onboarding', () => {
  test.use({ timezoneId: 'Europe/Moscow' });

  test('detects Russian on first visit, then honors explicit language choice and cancellation', async ({ page }) => {
    await page.goto('/mcp?from=locale');
    await expect(page).toHaveURL(/\/ru\/mcp\?from=locale$/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    const language = page.getByRole('button', { name: 'Язык', exact: true });
    await expect(language).toBeVisible();
    await language.click();
    await expect(page.getByRole('menuitemradio', { name: 'Русский' })).toHaveAttribute('aria-checked','true');
    await page.evaluate(() => window.addEventListener('vhouse:before-language-change', event => event.preventDefault(), { once: true }));
    await page.getByRole('menuitemradio', { name: 'English' }).click();
    await expect(page).toHaveURL(/\/ru\/mcp\?from=locale$/);
    await page.getByRole('menuitemradio', { name: 'English' }).click();
    await expect(page).toHaveURL(/\/en\/mcp\?from=locale$/);
    await page.getByRole('button', { name: 'Language', exact: true }).click();
    await page.getByRole('menuitemradio', { name: 'فارسی' }).click();
    await expect(page).toHaveURL(/\/mcp\?from=locale$/);
    await expect(page.locator('html')).toHaveAttribute('lang', 'fa');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await page.goto('/mcp');
    await expect(page.locator('html')).toHaveAttribute('lang', 'fa');
  });

  test('Russian mobile menu remains within the viewport and does not overflow', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/ru/mcp');
    await expect(page.locator('html')).toHaveAttribute('lang','ru');
    // Header or drawer provides the native language selection, rather than a separate ad-hoc control.
    const visible = page.getByRole('button',{name:'Язык',exact:true});
    if (!await visible.isVisible()) {
      await page.locator('.menu-trigger:visible').first().click();
    }
    await expect(visible).toBeVisible();
    await visible.click();
    const menu=page.getByRole('menu',{name:'Язык'});
    await expect(menu).toBeVisible();
    const box=await menu.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x+box!.width).toBeLessThanOrEqual(390);
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.y+box!.height).toBeLessThanOrEqual(844);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });
});
