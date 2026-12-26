import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { posix } from 'node:path';
import { docSections, docsRelease, matchingDocSections, readDocsLanguage, docsLocalePath } from '../apps/web/lib/vhouse-docs';
import { docsIndex, docsMarkdown } from '../apps/web/lib/vhouse-docs-text';
import { GET as indexRoute } from '../apps/web/app/docs/llms.txt/route';
import { GET as guideRoute } from '../apps/web/app/docs/guide.md/route';
import { translator } from '../apps/web/lib/locale';
import { agentSetupPrompt, agentTasks, type AgentTask } from '../apps/web/lib/agent-tasks';

test('public docs: complete localized content with safe stable destinations and task inventory', () => {
  assert.equal(new Set(docSections.map(s=>s.id)).size,docSections.length);
  assert.ok(docSections.length>=13);
  for (const language of ['en','fa','ru'] as const) {
    assert.equal(matchingDocSections(language,'').length,docSections.length);
    for (const section of docSections) {
      assert.ok(section.title[language].length>3);
      assert.ok(section.subtitle[language].length>3);
      assert.ok(section.body.length>=2);
      assert.ok(section.body.every(p=>p[language].length>30));
      assert.ok((section.links??[]).every(l=>l.label[language].length>0));
    }
    assert.ok(matchingDocSections(language,'read_project_signals').some(s=>s.id==='signals'));
    assert.equal(matchingDocSections(language,'some impossible unmatched query').length,0);
  }
  for (const section of docSections) for (const {href} of section.links??[]) {
    if(href.startsWith('/api/')) continue;
    if(href.startsWith('/')) {
      const route='apps/web/app'+href.split('#')[0];
      assert.ok(existsSync(route+'/page.tsx')||existsSync(route+'/route.ts'),href);
    }
    else assert.ok(href.startsWith('https://github.com/vhouse-community/vhouse/'),href);
  }
  assert.equal(readDocsLanguage('unknown','fa'),'fa');
  assert.equal(readDocsLanguage('ru','en'),'ru');
  assert.equal(docsLocalePath('/docs','ru'),'/ru/docs');
  assert.equal(docsLocalePath('/docs','fa'),'/fa/docs');
  assert.equal(docsLocalePath('/mcp#agent-request','ru'),'/ru/mcp#agent-request');
  assert.equal(docsLocalePath('/mcp#agent-request','fa'),'/fa/mcp#agent-request');
  for(const route of ['/docs/guide.md?lang=ru','/docs/llms.txt','/api/mcp','https://github.com/vhouse-community/vhouse']) assert.equal(docsLocalePath(route,'fa'),route);
  assert.ok(matchingDocSections('fa','تحليل').some(s=>s.id==='analytics'));
  assert.ok(matchingDocSections('ru','аналитика').some(s=>s.id==='analytics'));
  assert.equal(docsRelease.endpoint,'https://vhouse.org/api/mcp');
  assert.equal(Object.keys(agentTasks).length,6);
  for(const task of Object.keys(agentTasks) as AgentTask[]) {
    const ru=agentSetupPrompt(task,docsRelease.endpoint,translator('ru'));
    assert.match(ru,/[А-Яа-я]/);
    assert.ok(ru.includes(docsRelease.endpoint));
    assert.ok(!ru.includes('Use the V-House MCP server named vhouse over Streamable HTTP'));
    assert.notEqual(translator('ru')(agentTasks[task].title),agentTasks[task].title);
    const en=agentSetupPrompt(task,docsRelease.endpoint,translator('en'));
    for(const paragraph of en.split('\n\n')) assert.ok(!ru.includes(paragraph),task+': untranslated prompt paragraph');
  }
});

test('agent-readable documentation shares all localized sections and public links with the web guide', async()=>{
  const index=docsIndex('https://vhouse.org');
  assert.match(index,/https:\/\/vhouse.org\/docs\/guide.md\?lang=en/);
  assert.match(index,/tools-member.md/);
  assert.match(index,/references\/host-notifications.md/);
  assert.ok(index.includes('https://vhouse.org/ru/docs'));
  assert.ok(index.includes('https://vhouse.org/fa/docs'));
  for (const language of ['en','fa','ru'] as const) {
    const markdown=docsMarkdown(language,'https://vhouse.org');
    assert.ok(markdown.includes('https://vhouse.org'+docsLocalePath('/mcp#agent-request',language)));
    assert.ok(markdown.includes('https://vhouse.org'+docsLocalePath('/docs',language)));
    assert.ok(markdown.includes('references/host-notifications.md'));
    for (const section of docSections) {
      assert.ok(index.includes('#'+section.id));
      assert.ok(markdown.includes('## '+section.title[language]));
      assert.ok(markdown.includes('#'+section.id));
      for (const paragraph of section.body) assert.ok(markdown.includes(paragraph[language]));
      for (const tool of section.tools??[]) assert.ok(markdown.includes(tool));
    }
    const response=guideRoute(new Request('https://vhouse.org/docs/guide.md?lang='+language));
    assert.equal(response.headers.get('Content-Language'),language);
    assert.match(response.headers.get('Content-Type')!,/^text\/markdown/);
    assert.ok((await response.text()).includes(docSections[0].title[language]));
  }
  const response=indexRoute();
  assert.match(response.headers.get('Content-Type')!,/^text\/plain/);
  assert.match(await response.text(),/tools\/list/);
});

test('community parity documentation and review labels match the new scoped tools in all three languages',()=>{
  const tools=['prepare_help_request','prepare_discussion','prepare_group_post','prepare_group_membership','prepare_follow_maker','prepare_bookmark_post','prepare_mark_notification_read','read_group_members','read_maker_connections'];
  const actions=['help_request','discussion','group_post','group_membership','follow_maker','bookmark_post','mark_notification_read'];
  const operations=['join','leave','follow','unfollow','save','remove','mark_read'];
  for(const language of ['en','fa','ru'] as const) {
    const markdown=docsMarkdown(language,'https://vhouse.org');
    for(const tool of tools) assert.ok(markdown.includes(tool),language+': '+tool);
    const t=translator(language);
    for(const action of actions) assert.notEqual(t('Agent action: '+action),'Agent action: '+action);
    for(const operation of operations) assert.notEqual(t('Agent value: '+operation),'Agent value: '+operation);
  }
  for(const language of ['fa','ru'] as const) {
    const t=translator(language),en=translator('en');
    for(const action of actions) assert.notEqual(t('Agent action: '+action),en('Agent action: '+action),language+': '+action);
    for(const operation of operations) assert.notEqual(t('Agent value: '+operation),en('Agent value: '+operation),language+': '+operation);
  }
});

test('production web Docker build stages the canonical manifest used by public docs', () => {
  // The normal CI build uses the entire checkout, whereas the production
  // web-build stage has an explicit COPY allowlist for source files.
  const source = readFileSync('apps/web/lib/vhouse-docs.ts', 'utf8');
  const manifestImport = source.match(/^import manifest from ['"]([^'"]+)['"];/m);
  assert.ok(manifestImport, 'Public docs must import the canonical release manifest.');
  const manifestPath = posix.normalize(posix.join('apps/web/lib', manifestImport[1]));
  const dockerfile = readFileSync('deploy/Dockerfile', 'utf8');
  const stage = dockerfile.match(/^FROM dependencies AS web-build\r?\n([\s\S]*?)(?=^FROM )/m);
  assert.ok(stage, 'Production web-build stage is required.');
  const copies = [...stage[1].matchAll(/^COPY ([^\s]+) ([^\s]+)\s*$/gm)];
  assert.ok(copies.some(([, src, dest]) => src === manifestPath && dest === manifestPath),
    'The web-build stage must COPY the exact imported manifest into the corresponding workspace path.');
  const canonical = JSON.parse(readFileSync(manifestPath, 'utf8'));
  assert.deepEqual(docsRelease, {
    server: canonical.requires.mcpServer, skill: canonical.version, endpoint: canonical.server.url,
  });
});
