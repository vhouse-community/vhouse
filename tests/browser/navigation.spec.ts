import { test, expect } from '@playwright/test';

// Wide screens list every section in the sidebar; sidebar.spec.ts covers them.
for (const width of [320, 390, 900, 1023]) {
  test(`compact navigation exposes deployments and searchable sections at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/en/mcp');
    const navigation = page.getByRole('navigation', { name: width <= 850 ? 'Bottom navigation' : 'Main navigation', exact: true });
    const deployments = navigation.getByRole('link', { name: 'Deployments', exact: true });
    if (width <= 850) {
      await expect(navigation.getByRole('link')).toHaveCount(4);
      await expect(navigation.getByRole('link').nth(2)).toHaveAccessibleName('Explore');
      await expect(deployments).toHaveCount(0);
      await expect(navigation.getByRole('button', { name: 'More navigation' })).toHaveAttribute('data-selected', '');
    } else {
      await expect(deployments).toBeVisible();
    }
    const trigger = navigation.getByRole('button', { name: 'More navigation', exact: true });
    await trigger.click();
    const dialog = page.getByRole('dialog', { name: 'All of V-House' });
    await expect(dialog).toBeVisible();
    const filter = dialog.getByRole('searchbox', { name: 'Find a section' });
    await expect(filter).toBeFocused();
    await filter.fill('MCP');
    await expect(dialog.getByRole('link')).toHaveCount(1);
    await expect(dialog.getByRole('link', { name: 'AI assistant · MCP' })).toHaveAttribute('aria-current', 'page');
    await filter.fill('no-such-section');
    await expect(dialog.getByRole('status')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await trigger.click();
    await dialog.getByRole('link', { name: 'Deployments', exact: true }).click();
    await expect(page).toHaveURL(/\/en\/deployments$/);
    await expect(dialog).toHaveCount(0);
    if (width <= 850) await expect(trigger).toHaveAttribute('data-selected', '');
    else await expect(deployments).toHaveAttribute('aria-current', 'page');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBeTruthy();
  });
}
