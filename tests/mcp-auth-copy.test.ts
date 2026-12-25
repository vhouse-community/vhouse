import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isMcpInteractionDestination, mcpAuthTranslator } from '../apps/web/lib/mcp-auth';
import { translator } from '../apps/web/lib/locale';

test('MCP login recognizes only an exact interaction path and has Russian, English and Persian copy',()=>{
  assert.ok(isMcpInteractionDestination('/api/oauth/interaction/ABC_def-123'));
  for(const url of ['/mcp','/api/oauth/interaction/','//evil.test/api/oauth/interaction/abc','/api/oauth/interaction/abc?next=evil','/api/oauth/interaction/../evil','/api/oauth/interaction/a/restart']) assert.equal(isMcpInteractionDestination(url),false);
  assert.equal(mcpAuthTranslator('ru')('Continue with GitHub'),translator('ru')('Continue with GitHub'));
  assert.match(mcpAuthTranslator('ru')('Enter the 6-digit code sent to {email}.',{email:'test@example.test'}),/test@example.test/);
  assert.match(mcpAuthTranslator('fa')('Connect your AI to V-House'),/وی‌هاوس/);
  assert.equal(mcpAuthTranslator('en')('Connect your AI to V-House'),'Connect your AI to V-House');
});
