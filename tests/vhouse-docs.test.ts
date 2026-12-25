import assert from 'node:assert/strict';
import { test } from 'node:test';
import { existsSync } from 'node:fs';
import { docSections, docsRelease, matchingDocSections, readDocsLanguage } from '../apps/web/lib/vhouse-docs';
import { docsIndex, docsMarkdown } from '../apps/web/lib/vhouse-docs-text';
import { GET as indexRoute } from '../apps/web/app/docs/llms.txt/route';
import { GET as guideRoute } from '../apps/web/app/docs/guide.md/route';
import { docsTranslator } from '../apps/web/lib/vhouse-docs-prompts';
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
    if(href.startsWith('/')) assert.ok(existsSync('apps/web/app'+href.split('#')[0]+'/page.tsx'),href);
    else assert.ok(href.startsWith('https://github.com/vhouse-community/vhouse/'),href);
  }
  assert.equal(readDocsLanguage('unknown','fa'),'fa');
  assert.equal(readDocsLanguage('ru','en'),'ru');
  assert.ok(matchingDocSections('fa','تحليل').some(s=>s.id==='analytics'));
  assert.ok(matchingDocSections('ru','аналитика').some(s=>s.id==='analytics'));
  assert.equal(docsRelease.endpoint,'https://vhouse.org/api/mcp');
  assert.equal(Object.keys(agentTasks).length,6);
  for(const task of Object.keys(agentTasks) as AgentTask[]) {
    const ru=agentSetupPrompt(task,docsRelease.endpoint,docsTranslator('ru'));
    assert.match(ru,/[А-Яа-я]/);
    assert.ok(ru.includes(docsRelease.endpoint));
    assert.ok(!ru.includes('Use the V-House MCP server named vhouse over Streamable HTTP'));
    assert.notEqual(docsTranslator('ru')(agentTasks[task].title),agentTasks[task].title);
  }
});

test('agent-readable documentation shares all localized sections and public links with the web guide', async()=>{
  const index=docsIndex('https://vhouse.org');
  assert.match(index,/https:\/\/vhouse.org\/docs\/guide.md\?lang=en/);
  assert.match(index,/tools-member.md/);
  for (const language of ['en','fa','ru'] as const) {
    const markdown=docsMarkdown(language,'https://vhouse.org');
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
