import { test } from 'node:test';
import assert from 'node:assert/strict';
import { vhouseOnboardingPrompt, agentSetupPrompt } from '../apps/web/lib/agent-tasks';
import { translator } from '../apps/web/lib/locale';

test('one onboarding prompt is version-aware, project-scoped, quiet and does not authorize writes', () => {
  const endpoint='https://maker.example.test/api/mcp';
  const prompt=vhouseOnboardingPrompt(endpoint,translator('en'));
  assert.ok(prompt.includes(endpoint));
  assert.equal(prompt.split(endpoint).length,2);
  assert.match(prompt,/get_vhouse_agent_manifest/);
  assert.match(prompt,/SHA-256/);
  assert.match(prompt,/ask separately before that change/);
  assert.match(prompt,/https:\/\/github.com\/vhouse-community\/vhouse\/tree\/main\/skills\/vhouse/);
  assert.match(prompt,/installing the complete listed bundle/);
  assert.match(prompt,/Verify the skill is discoverable and activate it for this project/);
  assert.match(prompt,/No publication, deletion, outreach, vote, deployment, spending or admin change is authorized just by onboarding/);
  assert.match(prompt,/off, direct feedback only/);
  assert.match(prompt,/cannot support them/);
  assert.equal(vhouseOnboardingPrompt('',translator('en')),'');
  const fa=vhouseOnboardingPrompt(endpoint,translator('fa'));
  assert.ok(fa.includes(endpoint));
  assert.match(fa,/مهارت رسمی/);
  assert.match(fa,/خاموش، فقط بازخورد مستقیم/);
  assert.doesNotMatch(fa,/Connect me to V-House/);
  const ru=vhouseOnboardingPrompt(endpoint,translator('ru'));
  assert.ok(ru.includes(endpoint));
  assert.match(ru,/Подключи меня к V-House/);
  assert.match(ru,/SHA-256/);
  assert.match(ru,/выключено, только прямые отзывы/);
  assert.match(ru,/get_vhouse_agent_manifest/);
  assert.doesNotMatch(ru,/Connect me to V-House|Verify the connection through a harmless read/);
  for (const lang of ['en','fa','ru'] as const) {
    const translated = vhouseOnboardingPrompt(endpoint,translator(lang));
    assert.equal(translated.split(endpoint).length,2);
    assert.equal(translated.split('https://github.com/vhouse-community/vhouse/tree/main/skills/vhouse').length,2);
    assert.match(translated,/SHA-256/);
    assert.equal(translated.split('\n\n').length,5);
  }
  // Task-specific deep links and deployment requests remain exactly the same generator.
  assert.match(agentSetupPrompt('deployment',endpoint,translator('en')),/record_worker_preview/);
});

import { validatedMcpEndpoint } from '../apps/web/lib/mcp-endpoint';
test('onboarding endpoint cannot be guessed or copied from untrusted or invalid OAuth resource metadata',()=>{
  assert.equal(validatedMcpEndpoint('https://vhouse.org/api/mcp','http://localhost:4300'),'https://vhouse.org/api/mcp');
  assert.equal(validatedMcpEndpoint('https://preview.example.test/api/mcp','https://preview.example.test'),'https://preview.example.test/api/mcp');
  assert.equal(validatedMcpEndpoint('http://127.0.0.1:4300/api/mcp','http://127.0.0.1:4300'),'http://127.0.0.1:4300/api/mcp');
  for(const resource of [undefined,null,'https://attacker.example.test/api/mcp','http://vhouse.org/api/mcp','https://user:pass@vhouse.org/api/mcp','https://vhouse.org/api/mcp?token=foo','https://vhouse.org/api/mcp#x','https://vhouse.org/other']) {
    assert.throws(()=>validatedMcpEndpoint(resource,'https://vhouse.org'));
  }
});
