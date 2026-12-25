import { expect, test } from '@playwright/test';

test('MCP landing has one onboarding prompt including project skill and supports copy/preview', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read','clipboard-write']);
  const endpoint='https://vhouse.org/api/mcp';
  await page.route('**/.well-known/oauth-protected-resource/api/mcp',route=>route.fulfill({json:{resource:endpoint}}));
  await page.goto('/en/mcp');
  const cards=page.locator('article[data-task]');
  await expect(cards).toHaveCount(1);
  const card=page.locator('article[data-task="onboarding"]');
  await card.getByRole('button',{name:'View onboarding prompt'}).click();
  const dialog=page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  const prompt=await dialog.locator('[tabindex="0"]').textContent();
  expect(prompt).toContain(endpoint);
  expect(prompt).toContain('get_vhouse_agent_manifest');
  expect(prompt).toContain('activate it for this project');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await card.getByRole('button',{name:'Copy onboarding prompt'}).click();
  await expect(card.getByRole('button',{name:'Copied'})).toBeVisible();
  expect(await page.evaluate(()=>navigator.clipboard.readText())).toBe(prompt);
  await card.getByLabel('Prompt language').selectOption('ru');
  await card.getByRole('button',{name:'View onboarding prompt'}).click();
  await expect(dialog.locator('[tabindex="0"]')).toContainText('Подключи меня к V-House');
  await page.keyboard.press('Escape');
  await card.getByLabel('Prompt language').selectOption('fa');
  await card.getByRole('button',{name:'View onboarding prompt'}).click();
  await expect(dialog.locator('[tabindex="0"]')).toContainText('مهارت رسمی');
  await expect(dialog.locator('[tabindex="0"]')).toHaveAttribute('dir','rtl');
  await page.keyboard.press('Escape');
  // The localized Russian route uses its native dictionary and defaults the prompt to Russian.
  await page.goto('/ru/mcp');
  const russianCard=page.locator('article[data-task="onboarding"]');
  await expect(russianCard.getByLabel('Язык запроса')).toHaveValue('ru');
  await russianCard.getByRole('button',{name:'Посмотреть запрос для подключения'}).click();
  await expect(page.getByRole('dialog').locator('[tabindex="0"]')).toContainText('Подключи меня к V-House');
  await page.keyboard.press('Escape');
  // Existing focused task link stays available without six competing prompt cards.
  await page.goto('/en/mcp?task=deployment');
  await expect(page.locator('article[data-task]')).toHaveCount(1);
  await expect(page.locator('article[data-task="deployment"]')).toBeVisible();
});

test('MCP landing disables onboarding copy when discovery fails and permits safe retry', async ({page})=>{
  let valid=false;
  await page.route('**/.well-known/oauth-protected-resource/api/mcp',route=>route.fulfill({json:{resource:valid?'https://vhouse.org/api/mcp':'https://unrelated.example.test/api/mcp'}}));
  await page.goto('/en/mcp');
  const card=page.locator('article[data-task="onboarding"]');
  await expect(page.getByText('Could not verify the MCP server address.',{exact:false})).toBeVisible();
  await expect(card.getByRole('button',{name:'Copy onboarding prompt'})).toBeDisabled();
  valid=true;
  await page.getByRole('alert').filter({hasText:'Could not verify the MCP server address.'}).getByRole('button',{name:'Try again',exact:true}).click();
  await expect(card.getByRole('button',{name:'Copy onboarding prompt'})).toBeEnabled();
});
