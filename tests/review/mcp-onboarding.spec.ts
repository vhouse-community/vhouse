import { expect, test } from '@playwright/test';
import { vhouseOnboardingPrompt } from '../../apps/web/lib/agent-tasks';
import { translator, type Locale } from '../../apps/web/lib/locale';

test('MCP landing previews the prompt, expands inline, and always copies the full prompt in all three languages', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read','clipboard-write']);
  const endpoint='https://vhouse.org/api/mcp';
  await page.route('**/.well-known/oauth-protected-resource/api/mcp',route=>route.fulfill({json:{resource:endpoint}}));
  await page.goto('/en/mcp');
  const cards=page.locator('article[data-task]');
  await expect(cards).toHaveCount(1);
  const card=page.locator('article[data-task="onboarding"]');
  const visiblePrompt=card.locator('[data-onboarding-prompt]');
  const languages=card.getByRole('combobox',{name:'Prompt language'});
  const copy=card.locator('button.primary');
  await expect(copy).toHaveCount(1);
  await expect(card.locator('button').first()).toHaveClass(/primary/);
  await expect(card.getByRole('button',{name:'View onboarding prompt'})).toHaveCount(0);
  await expect(card.locator('dialog')).toHaveCount(0);
  await expect(page.getByText('For Codex, Claude, Cursor, VS Code, ChatGPT and other compatible MCP clients.',{exact:true})).toHaveCount(0);
  await expect(card.getByText('Connects V-House to your AI',{exact:false})).toHaveCount(0);
  await expect(page.getByText('Connects V-House to your AI',{exact:false})).toBeVisible();
  for (const [locale, label] of [['en','English'],['ru','Русский'],['fa','فارسی']] as const) {
    if (locale !== 'en') {
      await languages.focus();
      await page.keyboard.press('Enter');
      await page.getByRole('option',{name:label}).click();
    }
    await expect(visiblePrompt).toBeVisible();
    await expect(visiblePrompt).toHaveAttribute('lang',locale);
    await expect(visiblePrompt).toHaveAttribute('dir',locale==='fa'?'rtl':'ltr');
    await expect(visiblePrompt).toContainText(endpoint);
    const prompt=vhouseOnboardingPrompt(endpoint,translator(locale));
    expect(await visiblePrompt.textContent()).toBe(prompt);
    const toggle=card.getByRole('button',{name:'Expand prompt'});
    await expect(toggle).toHaveAttribute('aria-expanded','false');
    await expect(toggle).toHaveAttribute('aria-controls',(await visiblePrompt.getAttribute('id'))!);
    expect(await visiblePrompt.evaluate(el=>el.clientHeight<=156&&el.scrollHeight>el.clientHeight)).toBe(true);
    const copyBox=await copy.boundingBox(), promptBox=await visiblePrompt.boundingBox();
    expect(copyBox!.y+copyBox!.height).toBeLessThan(promptBox!.y);
    await copy.click();
    expect(await page.evaluate(()=>navigator.clipboard.readText())).toBe(prompt);
    await toggle.click();
    await expect(card.getByRole('button',{name:'Collapse prompt'})).toHaveAttribute('aria-expanded','true');
    expect(await visiblePrompt.evaluate(el=>el.scrollHeight<=el.clientHeight+1)).toBe(true);
    await copy.click();
    expect(await page.evaluate(()=>navigator.clipboard.readText())).toBe(prompt);
    await card.getByRole('button',{name:'Collapse prompt'}).click();
    await expect(toggle).toHaveAttribute('aria-expanded','false');
  }
  await expect(page.getByRole('link', { name: 'MCP guide' })).toHaveAttribute('href','/en/mcp/docs');
  await expect(page.getByRole('link', { name: 'All V-House docs' })).toHaveAttribute('href','/en/docs');
  await expect(page.getByRole('link', { name: 'llms.txt', exact: true })).toHaveAttribute('href','/docs/llms.txt');
  await expect(page.getByRole('link', { name: 'Markdown guide' })).toHaveAttribute('href','/docs/guide.md');
  await expect(page.getByRole('link', { name: 'Review drafts' })).toBeVisible();
  await expect(page.getByText('Illustrative example', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading',{name:'V-House MCP (Connector)', exact:true})).toBeVisible();
  await expect(page.locator('[class*="protocolMark"]')).toBeVisible();
  await page.emulateMedia({reducedMotion:'reduce'});
  const laptop=page.locator('[class*="laptopFrame"]');
  await expect(laptop).toBeVisible();
  const walkthrough=laptop.locator('video');
  await expect(walkthrough).toHaveAttribute('src','/mcp-walkthrough.webm');
  await expect(walkthrough).toHaveAttribute('poster','/mcp-walkthrough.webp');
  await expect(laptop).toHaveAttribute('data-media-mode','poster');
  expect(await laptop.evaluate(el=>getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
  const poster=laptop.locator('img');
  await expect.poll(()=>poster.evaluate(el=>el.complete&&el.naturalWidth>0)).toBe(true);
  expect(await poster.evaluate(el=>{const c=document.createElement('canvas');c.width=c.height=1;const ctx=c.getContext('2d')!;ctx.drawImage(el,0,0,1,1,0,0,1,1);return ctx.getImageData(0,0,1,1).data[3]})).toBe(0);
  await expect.poll(()=>walkthrough.evaluate(el=>el.paused)).toBe(true);
  expect(await walkthrough.evaluate(el=>el.muted&&el.playsInline&&!el.loop)).toBe(true);
  await expect(page.getByText('Copy the prompt, paste it into your AI, send it, then sign in and approve.',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Play setup demo'})).toHaveCount(0);
  const faq=page.locator('section').filter({has:page.getByRole('heading',{name:'Frequently asked questions'})});
  await expect(faq.locator('details')).toHaveCount(7);
  await faq.getByText('Can my AI publish changes by itself?',{exact:true}).click();
  await expect(faq.getByText('Connecting alone does not authorize publishing.',{exact:false})).toBeVisible();

  const manual=page.locator('details#connect-agent');
  await expect(manual).not.toHaveAttribute('open','');
  await manual.locator('summary').focus();
  await page.keyboard.press('Enter');
  await expect(manual).toHaveAttribute('open','');
  await manual.getByRole('tab', {name: 'ChatGPT', exact:true}).click();
  await expect(manual.getByText(/availability depends on your plan/)).toBeVisible();
  // Existing focused task link stays available without six competing prompt cards.
  await page.goto('/en/mcp?task=deployment');
  await expect(page.locator('article[data-task]')).toHaveCount(1);
  await expect(page.locator('article[data-task="deployment"]')).toBeVisible();
});

test('MCP walkthrough plays genuine alpha media exactly once', async ({page})=>{
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.goto('/en/mcp');
  const laptop=page.locator('[class*="laptopFrame"]');
  await laptop.scrollIntoViewIfNeeded();
  const playing=laptop.locator('video[src="/mcp-walkthrough.webm"]');
  await expect(laptop).toHaveAttribute('data-media-mode','video');
  await expect.poll(()=>playing.evaluate(el=>Number.isFinite(el.duration)&&el.duration>0&&el.duration<5)).toBe(true);
  await expect.poll(()=>playing.evaluate(el=>el.currentTime>0)).toBe(true);
  expect(await playing.evaluate(el=>{const c=document.createElement('canvas');c.width=c.height=1;const ctx=c.getContext('2d')!;ctx.drawImage(el,0,0,1,1,0,0,1,1);return ctx.getImageData(0,0,1,1).data[3]})).toBe(0);
  await expect.poll(()=>playing.evaluate(el=>el.ended),{timeout:10000}).toBe(true);
  expect(await playing.evaluate(el=>el.paused&&!el.loop)).toBe(true);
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

test('MCP onboarding defaults to English on every locale and fits narrow and wide layouts', async ({page,context})=>{
  await context.grantPermissions(['clipboard-read','clipboard-write']);
  await page.route('**/.well-known/oauth-protected-resource/api/mcp',route=>route.fulfill({json:{resource:'https://vhouse.org/api/mcp'}}));
  for (const {width, language, colorScheme} of [
    {width:320, language:'en', colorScheme:'light'},
    {width:390, language:'fa', colorScheme:'dark'},
    {width:390, language:'ru', colorScheme:'dark'},
    {width:851, language:'en', colorScheme:'dark'},
    {width:1440, language:'en', colorScheme:'light'},
  ] as const) {
    await page.setViewportSize({width,height:900});
    await page.emulateMedia({colorScheme});
    await page.goto('/'+language+'/mcp');
    if(await page.locator('html').getAttribute('data-theme')!==colorScheme){
      await page.evaluate(theme=>localStorage.setItem('vhouse:theme',theme),colorScheme);
      await page.reload();
    }
    await expect(page.locator('html')).toHaveAttribute('data-theme',colorScheme);
    await expect(page.locator('html')).toHaveAttribute('lang',language);
    if(language==='fa'){
      await expect(page.getByText(translator('fa')('Connects V-House to your AI and enables its project skill where supported. You stay in control of what gets published.'),{exact:false})).toContainText('Skill');
      await expect(page.getByText(translator('fa')('How do I connect and use the project skill?'),{exact:true})).toContainText('Skill');
    }
    await expect(page.getByRole('heading',{name:'V-House MCP ('+translator(language as Locale)('Connector')+')',exact:true})).toBeVisible();
    await expect(page.locator('section[aria-labelledby="capabilities-heading"]').getByRole('link',{name:translator(language as Locale)('MCP access'),exact:true})).toHaveAttribute('href',language==='fa'?'/mcp/access':('/'+language+'/mcp/access'));
    const card=page.locator('article[data-task="onboarding"]');
    await expect(card).toBeVisible();
    await expect(page.locator('article[data-task]')).toHaveCount(1);
    const copy=card.locator('button.primary');
    await expect(copy).toBeEnabled();
    const prompt=card.locator('[data-onboarding-prompt]');
    await expect(prompt).toHaveAttribute('lang','en');
    await expect(prompt).toHaveAttribute('dir','ltr');
    expect(await prompt.textContent()).toBe(vhouseOnboardingPrompt('https://vhouse.org/api/mcp',translator('en')));
    expect(await prompt.evaluate(el=>el.clientHeight<=156&&el.scrollHeight>el.clientHeight)).toBe(true);
    if(language!=='en'){
      const select=card.getByRole('combobox',{name:translator(language as Locale)('Prompt language')});
      await select.click();
      await page.getByRole('option',{name:language==='fa'?'فارسی':'Русский'}).click();
      await expect(prompt).toHaveAttribute('lang',language);
      await expect(prompt).toHaveAttribute('dir',language==='fa'?'rtl':'ltr');
      const translated=vhouseOnboardingPrompt('https://vhouse.org/api/mcp',translator(language as Locale));
      expect(await prompt.textContent()).toBe(translated);
      expect(await prompt.evaluate(el=>el.clientHeight<=156&&el.scrollHeight>el.clientHeight)).toBe(true);
      await copy.click();
      expect(await page.evaluate(()=>navigator.clipboard.readText())).toBe(translated);
      if(language==='fa')expect(await prompt.evaluate(el=>getComputedStyle(el).fontFamily)).toMatch(/Vazirmatn/);
    }
    const toggler=card.getByRole('button',{name:translator(language as Locale)('Expand prompt')});
    await expect(toggler).toHaveAttribute('aria-expanded','false');
    await toggler.click();
    await expect(card.getByRole('button',{name:translator(language as Locale)('Collapse prompt')})).toHaveAttribute('aria-expanded','true');
    expect(await prompt.evaluate(el=>el.scrollHeight<=el.clientHeight+1)).toBe(true);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await card.getByRole('button',{name:translator(language as Locale)('Collapse prompt')}).click();
    await page.evaluate(()=>window.scrollTo(0,0));
    const box=await copy.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.y+box!.height).toBeLessThanOrEqual(900);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.locator('details#connect-agent summary').click();
    await expect(page.locator('details#connect-agent')).toHaveAttribute('open','');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});

test('MCP walkthrough uses transparent animation fallback when decoded video has no alpha', async ({page})=>{
  await page.addInitScript(()=>{
    localStorage.setItem('vhouse:theme','light');
    const original=CanvasRenderingContext2D.prototype.getImageData;
    CanvasRenderingContext2D.prototype.getImageData=function(...args:Parameters<typeof original>){
      const result=original.apply(this,args);
      if(this.canvas.width===1&&this.canvas.height===1)result.data[3]=255;
      return result;
    };
  });
  await page.emulateMedia({colorScheme:'light',reducedMotion:'no-preference'});
  await page.goto('/en/mcp');
  await expect(page.locator('html')).toHaveAttribute('data-theme','light');
  const laptop=page.locator('[class*="laptopFrame"]');
  await laptop.scrollIntoViewIfNeeded();
  await expect(laptop).toHaveAttribute('data-media-mode','fallback');
  await expect(laptop.locator('source')).toHaveAttribute('srcset','/mcp-walkthrough-fallback.webp');
  expect(await laptop.locator('video').evaluate(el=>el.paused&&getComputedStyle(el).opacity==='0')).toBe(true);
  await expect.poll(()=>laptop.locator('img').evaluate(el=>el.complete&&el.naturalWidth>0)).toBe(true);
  await page.emulateMedia({reducedMotion:'reduce'});
  await expect(laptop).toHaveAttribute('data-media-mode','poster');
  await expect(laptop.locator('source')).toHaveAttribute('srcset','/mcp-walkthrough.webp');
});
