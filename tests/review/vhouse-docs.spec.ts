import { test, expect } from '@playwright/test';

test('public docs launch, deep links, search, all six requests and language direction', async ({page})=>{
  await page.goto('/en/docs');
  await expect(page.getByRole('heading',{name:'V-House documentation',exact:true})).toBeVisible();
  await expect(page.getByRole('link',{name:'Connect your AI — one prompt'})).toHaveAttribute('href','/en/mcp#agent-request');
  const query=page.getByRole('searchbox',{name:'Search documentation'});
  await query.fill('read_project_signals');
  await expect(page.locator('#signals')).toBeVisible();
  await expect(page.locator('#about')).toHaveCount(0);
  await query.fill('unmatchabledocsquery');
  await expect(page.getByText('No sections match.',{exact:false})).toBeVisible();
  await page.getByRole('button',{name:'Clear search'}).click();
  await expect(page.locator('#task-prompts details')).toHaveCount(6);
  await page.locator('#task-prompts summary').filter({hasText:'List a project'}).click();
  await expect(page.locator('#task-prompts details[open]')).toContainText('attach_project_draft_images');
  await page.getByRole('link',{name:'Русский',exact:true}).click();
  await expect(page.locator('#docs-top')).toHaveAttribute('lang','ru');
  await expect(page.getByRole('heading',{name:'Документация V-House',exact:true})).toBeVisible();
  await page.getByRole('link',{name:'فارسی',exact:true}).last().click();
  await expect(page.locator('#docs-top')).toHaveAttribute('dir','rtl');
  await page.setViewportSize({width:375,height:812});
  const overflow=await page.locator('#docs-top').evaluate(el=>el.scrollWidth>el.clientWidth+1);
  expect(overflow).toBe(false);
  await page.goto('/en/mcp/docs');
  await expect(page.getByRole('heading',{name:'V-House MCP documentation'})).toBeVisible();
  await expect(page.locator('#mcp-overview')).toBeVisible();
  await expect(page.locator('#reference a[href*="tools-member.md"]')).toBeVisible();
});
