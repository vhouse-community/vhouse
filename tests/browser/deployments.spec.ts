import { expect, test } from "@playwright/test";

// Cold compilation/hydration on the shared development machine can take longer than a production navigation.
test.setTimeout(90_000);

test("deployment setup selects a GitHub repository and both hosting destinations", async ({ page }, testInfo) => {
  const targets: Array<Record<string, unknown>> = [];
  let submissions = 0;
  const accountId = "a".repeat(32);
  await page.route("**/api/deployments**", async route => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace(/^\/api/, "");
    let response: unknown;
    if (path === "/deployments") response = {
      connections: ["github", "railway", "cloudflare"].map(provider => ({ provider, configured: true, connection: { label: "Fictional maker" }, installUrl: null })),
      projects: [{ id: "local-project", name: "My full-stack project", slug: "my-project", repositoryUrl: "https://github.com/maker/demo" }], targets,
    };
    else if (path === "/deployments/github/installations") response = { items: [{ id: 7, name: "maker" }], hasMore: false };
    else if (path === "/deployments/github/repositories") response = { items: [{ id: 42, fullName: "maker/demo", defaultBranch: "main", installationId: 7 }], hasMore: false };
    else if (path === "/deployments/github/branches") response = { items: ["main", "staging"], hasMore: false };
    else if (path === "/deployments/destinations/railway") response = { projects: [{ id: "railway-project", name: "Personal project", environments: [{ id: "env", name: "production" }] }] };
    else if (path === "/deployments/destinations/cloudflare") response = url.searchParams.has("accountId") ? { tokens: [{ id: "token", name: "Build token" }] } : { accounts: [{ id: accountId, name: "Personal Cloudflare account" }], hasMore: false };
    else if (path === "/deployments/targets" && route.request().method() === "POST") {
      const body = route.request().postDataJSON();
      expect(body.repository).toBe("maker/demo"); expect(body.branch).toBe("main");
      if (body.provider === "railway") { expect(body.config.railwayProjectId).toBe("railway-project"); expect(body.config.railwayEnvironmentId).toBe("env"); }
      else { expect(body.config.cloudflareAccountId).toBe(accountId); expect(body.config.cloudflareWorkerName).toBe("demo-worker"); }
      const target = { ...body, id: `target-${targets.length + 1}`, activeRunId: null, runs: [] };
      targets.push(target); response = { id: target.id };
    }
    else if (path === "/deployments/targets/target-1/deploy") {
      submissions++;
      expect(route.request().postDataJSON().requestKey).toMatch(/^[a-f0-9-]{36}$/);
      targets[0].activeRunId = "run-1";
      targets[0].runs = [{ id: "run-1", status: "building", url: null, errorCode: null, createdAt: new Date().toISOString() }];
      response = { id: "run-1", status: "queued" };
    } else return route.fulfill({ status: 404, json: { message: `Unexpected test route ${path}` } });
    await route.fulfill({ json: response });
  });
  await page.goto("/en/deployments?project=my-project");
  await expect(page.getByRole("heading", { name: "Deployments", exact: true })).toBeVisible();
  async function select(label: string, value: string) {
    await page.getByRole("combobox", { name: label, exact: true }).click();
    await page.getByRole("option", { name: value, exact: true }).click();
  }
  await select("GitHub repository", "maker/demo");
  await select("Railway project", "Personal project");
  await select("Environment", "production");
  await page.getByRole("button", { name: "Add service", exact: true }).click();
  await page.getByText("Advanced service actions", { exact: true }).click();
  await expect(page.getByRole("button", { name: "Deploy", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Deploy", exact: true }).click();
  await expect(page.getByRole("region", { name: "Deployment services", exact: true }).getByText("Building", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Deployment in progress", exact: true })).toBeDisabled();
  expect(submissions).toBe(1);
  await select("Hosting service", "Cloudflare");
  await select("Cloudflare account", "Personal Cloudflare account");
  await page.getByLabel("New Worker name", { exact: true }).fill("demo-worker");
  await select("Cloudflare build token", "Build token");
  await page.getByRole("button", { name: "Add service", exact: true }).click();
  await expect(page.getByText("Ready to deploy. No hosting resources are created until you press Deploy.")).toBeVisible();
  expect(targets.length).toBe(2);
  await page.screenshot({ path: testInfo.outputPath("deployments-desktop.png"), fullPage: true });
  await page.setViewportSize({ width: 320, height: 900 });
  await expect(page.getByRole("heading", { name: "Deployment services", exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.goto("/deployments?project=my-project");
  await expect(page.getByRole("heading", { name: "استقرارها", exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "سرویس‌های استقرار", exact: true })).toBeVisible({ timeout: 20_000 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath("deployments-mobile-fa.png"), fullPage: true });
});

test("deployment page has a Persian sign-in state and does not expose a setup form to guests", async ({ page }) => {
  await page.route("**/api/deployments", route => route.fulfill({ status: 401, json: { message: "Sign in" } }));
  await page.goto("/deployments");
  await expect(page.getByRole("heading", { name: "استقرارها", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "برای مدیریت استقرارها وارد شوید." })).toBeVisible();
  await expect(page.getByRole("button", { name: "افزودن سرویس" })).toHaveCount(0);
});

for (const locale of ['en', 'fa'] as const) {
  test(`${locale}: MCP request is localized without an existing project or an in-app prompt`, async ({ page, context }, testInfo) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.route('**/api/deployments', route => route.fulfill({ json: { connections: [], projects: [], targets: [] } }));
    await page.goto(locale === 'en' ? '/en/deployments' : '/deployments');
    await expect(page.locator('html')).toHaveAttribute('lang', locale);
    await expect(page.locator('html')).toHaveAttribute('dir', locale === 'fa' ? 'rtl' : 'ltr');
    await expect(page.getByRole('textbox', { name: 'Your deployment prompt' })).toHaveCount(0);
    const copyLabel = locale === 'fa' ? 'کپی درخواست دیپلوی' : 'Copy deployment request';
    const copiedLabel = locale === 'fa' ? 'درخواست دیپلوی کپی شد' : 'Deployment request copied';
    await page.getByRole('button', { name: copyLabel, exact: true }).click();
    await expect(page.getByRole('button', { name: copiedLabel, exact: true })).toBeVisible();
    const prompt = await page.evaluate(() => navigator.clipboard.readText());
    expect(prompt).toContain(`${new URL(page.url()).origin}/api/mcp`);
    for (const tool of ['start_deployment_request', 'claim_deployment_request', 'publish_deployment_project', 'record_worker_preview']) expect(prompt).toContain(tool);
    if (locale === 'fa') {
      expect(prompt).toContain('ممکن است هنوز پروژه‌ای در وی‌هاوس یا مخزن Git نداشته باشم');
      expect(prompt).toContain('Git را راه‌اندازی');
      expect(prompt).toContain('به زبان من');
      expect(prompt).toContain('۶۰ دقیقه');
      expect(prompt).toContain('لینک خصوصی');
      expect(prompt).not.toContain('Use my deployment goal from this conversation');
      await expect(page.getByText('ارسال به دستیار', { exact: true })).toBeVisible();
      await expect(page.getByText('Your assistant can add your project and set up Git. Copy the deployment request above to get started.', { exact: true })).toHaveCount(0);
    } else {
      expect(prompt).toContain('no V-House project or Git repository');
      expect(prompt).toContain('initialize Git');
      expect(prompt).toContain('60 minutes');
      expect(prompt).toContain('private Cloudflare claim link');
      await expect(page.getByText('Send to your assistant', { exact: true })).toBeVisible();
    }
    expect(prompt).not.toContain('deploy_requested_application');
    expect(prompt).not.toContain('read_deployment_repositories');
    expect(prompt).toContain('verify_worker_deployment');
    expect(prompt).toContain('wrangler deploy --temporary');
    expect(prompt).not.toContain('read_deployment_requests({requestId:');
    expect(prompt).not.toContain('Project explicitly selected for this request:');
    await page.screenshot({ path: testInfo.outputPath(`deployment-${locale}-desktop.png`), fullPage: true });
    await page.setViewportSize({ width: 320, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await expect(page.getByRole('button', { name: copiedLabel, exact: true })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath(`deployment-${locale}-mobile.png`), fullPage: true });
    for (const [index, hosting] of [[1, 'cloudflare'], [2, 'railway']] as const) {
      await page.getByRole('radio').nth(index).check();
      await page.getByRole('button', { name: copyLabel, exact: true }).click();
      await expect(page.getByRole('button', { name: copiedLabel, exact: true })).toBeVisible();
      const selected = await page.evaluate(() => navigator.clipboard.readText());
      expect(selected).toContain('read_deployment_repositories');
      expect(selected).toContain('hosting:' + hosting);
      expect(selected.includes('wrangler deploy --temporary')).toBe(index === 1);
      expect(selected.includes('deploy_requested_application')).toBe(index === 2);
      expect(selected).toContain(locale === 'fa' ? 'کد را از GitHub بگیر' : 'Use GitHub as source');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }
  });
}

test('a project without a website can continue to its own deployment after saving', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const maker = { name: 'Test Maker', handle: 'maker', skills: [], lookingFor: [] };
  const project = { id: 'example-id', slug: 'example-web', name: 'Example Web', repositoryUrl: 'https://github.com/maker/example-web' };
  await page.route('**/api/auth/me', route => route.fulfill({ json: maker }));
  await page.route('**/api/deployments', route => route.fulfill({ json: { connections: [], targets: [], projects: [project] } }));
  await page.route('**/api/projects', route => route.fulfill({ json: project }));
  await page.goto('/en/submit');
  const offer = page.getByRole('checkbox', { name: 'Get a public link after saving' });
  await expect(offer).toHaveCount(0);
  await page.locator('summary', { hasText: 'More details' }).click();
  await page.locator('[name=repositoryUrl]').fill(project.repositoryUrl);
  await offer.check();
  await page.locator('[name=website]').fill('https://example.test');
  await expect(offer).toHaveCount(0);
  await page.locator('[name=website]').clear();
  await expect(offer).not.toBeChecked();
  await offer.check();
  await page.locator('[name=name]').fill(project.name);
  await page.locator('[name=tagline]').fill('A test project for the web');
  await page.locator('textarea[name=description]').fill('A new project ready for deployment.');
  await page.locator('input[type=file][multiple]').setInputFiles({
    name: 'sample.png', mimeType: 'image/png', buffer: await page.screenshot()
  });
  await page.getByRole('button', { name: 'Save and continue to deployment' }).click();
  await expect(page).toHaveURL(/deployments\?project=example-web/);
  await page.getByRole('button', { name: 'Copy deployment request', exact: true }).click();
  await expect(page.getByText('Deployment request copied', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('projectId: example-id');
});

test('MCP preview and deployment handoff use the same authorized endpoint', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const resource = 'https://vhouse.org/api/mcp';
  await page.route('**/.well-known/oauth-protected-resource/api/mcp', route => route.fulfill({ json: { resource } }));
  await page.goto('/en/mcp?task=deployment');
  const card = page.locator('article[data-task="deployment"]');
  await card.getByRole('button', { name: /View request/ }).click();
  const dialog = page.getByRole('dialog');
  const full = await dialog.locator('[tabindex="0"]').textContent();
  expect(full).toContain(resource);
  expect(full).toContain('record_worker_preview');
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await card.getByRole('button', { name: /Copy request/ }).click();
  await expect(card.getByRole('button', { name: 'Copied' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(full);
  await page.goto('/en/deployments');
  await page.getByRole('button', { name: 'Copy deployment request', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Deployment request copied' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(full);
});
