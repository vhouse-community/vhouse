import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BadRequestException, ConflictException, ForbiddenException, HttpException, InternalServerErrorException, UnauthorizedException } from '@nestjs/common';
import { HostingError } from '../src/deployments/http';
import { mcpErrorResult, mcpErrorPayload } from '../src/mcp-errors';

const origin = 'https://vhouse.example';

test('domain error retains text consumers and offers identical structured content', () => {
  const result = mcpErrorResult(new ConflictException('This request key belongs to a different draft.'), origin);
  assert.equal(result.isError, true);
  assert.equal(result.content[0].type, 'text');
  assert.deepEqual(JSON.parse(result.content[0].text), result.structuredContent);
  assert.equal(result.structuredContent.statusCode, 409);
  assert.equal(result.structuredContent.status, 409);
  assert.equal(result.structuredContent.code, 'conflict');
  assert.equal(result.structuredContent.message, 'This request key belongs to a different draft.');
  assert.equal(result.structuredContent.retryable, false);
  assert.equal(result.structuredContent.nextAction.type, 'refresh');
});

test('public validation messages preserve the string/array type but not arbitrary metadata', () => {
  const payload = mcpErrorPayload(new BadRequestException({ message: ['Choose a project.', 'Invalid value.'], internal: 'secret', statusCode: 999 }), origin);
  assert.deepEqual(payload.message, ['Choose a project.', 'Invalid value.']);
  assert.equal(payload.statusCode, 400);
  assert.equal(payload.code, 'invalid_input');
  assert.equal(payload.error, 'Bad Request');
  assert.ok(!JSON.stringify(payload).includes('secret'));
});

test('unhandled and 5xx exceptions never return private message, stack or cause', () => {
  for (const error of [
    new Error('private database URL'),
    new InternalServerErrorException({ message: 'private database URL', cause: 'private trace' }),
    new HttpException('private upstream body', 503),
    'private thrown value',
  ]) {
    const payload = mcpErrorPayload(error, origin);
    assert.ok(payload.status >= 500);
    assert.ok(!JSON.stringify(payload).includes('private'));
    assert.equal(payload.nextAction.type, 'check_status');
  }
});

test('known accidental credential patterns and overlong messages are suppressed', () => {
  for (const msg of ['Authorization: Bearer super-secret', 'access_token=secret', 'vhak_must_not_escape', 'postgres://user:pass@host/db', 'failed\n  at src/internal.ts:1', 'x'.repeat(1001)]) {
    assert.equal(mcpErrorPayload(new BadRequestException(msg), origin).message, 'Bad Request');
  }
});

test('provider reconnect preserves existing code/message/link and uses canonical origin', () => {
  const payload = mcpErrorPayload(new HostingError('reconnect_required'), origin);
  assert.equal(payload.code, 'reconnect_required');
  assert.equal(payload.status, 401);
  assert.equal(payload.connectionUrl, origin + '/deployments');
  assert.equal(payload.nextAction.url, origin + '/deployments');
  assert.equal(payload.nextAction.type, 'reauthorize');
  assert.equal(payload.retryable, false);
  assert.equal(payload.message, 'Connect or reconnect the required account in V-House, then continue the same request.');
});

test('rate limit delay is bounded and retry instructions prohibit uncertain duplicate writes', () => {
  const payload = mcpErrorPayload(new HostingError('provider_rate_limited', 9000), origin);
  assert.equal(payload.retryAfterSeconds, 3600);
  assert.equal(payload.retryable, true);
  assert.match(payload.nextAction.message, /original operation completed/);
  assert.match(payload.nextAction.message, /same request key/);
  assert.equal(mcpErrorPayload(new HostingError('provider_rate_limited', Infinity), origin).retryAfterSeconds, undefined);
});

test('unknown provider codes and invalid app origins cannot disclose data or add unsafe links', () => {
  const payload = mcpErrorPayload(new HostingError('private-provider-token'), 'https://user:pass@example.test');
  assert.equal(payload.code, 'provider_request_failed');
  assert.equal(payload.connectionUrl, undefined);
  assert.equal(payload.nextAction.url, undefined);
  assert.ok(!JSON.stringify(payload).includes('private'));
  assert.equal(mcpErrorPayload(new ForbiddenException(), 'javascript:alert(1)').nextAction.url, undefined);
  assert.equal(mcpErrorPayload(new UnauthorizedException(), 'http://localhost:3000/').nextAction.url, 'http://localhost:3000/mcp');
});

test('installed MCP SDK can send the additive error through both supported wire eras', async () => {
  const { createMcpHandler, McpServer } = await import('@modelcontextprotocol/server');
  const handler = createMcpHandler(() => {
    const server = new McpServer({ name: 'error-fixture', version: '1.0.0' });
    server.registerTool('fail', { description: 'Error compatibility fixture' }, async () => mcpErrorResult(new ConflictException('Refresh the draft.'), origin));
    return server;
  }, { responseMode: 'json' });
  try {
    for (const version of ['2025-11-25', '2026-07-28']) {
      const params = version === '2026-07-28'
        ? { name: 'fail', arguments: {}, _meta: { 'io.modelcontextprotocol/protocolVersion': version, 'io.modelcontextprotocol/clientInfo': { name: 'error-test', version: '1.0.0' }, 'io.modelcontextprotocol/clientCapabilities': {} } }
        : { name: 'fail', arguments: {} };
      const response = await handler.fetch(new Request(origin + '/api/mcp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'MCP-Protocol-Version': version, ...(version === '2026-07-28' ? { 'Mcp-Method': 'tools/call', 'Mcp-Name': 'fail' } : {}) },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params }),
      }));
      const text = await response.text();
      assert.equal(response.status, 200, version + " " + text);
      const decoded = JSON.parse(response.headers.get('content-type')?.includes('text/event-stream') ? text.split('\n').find(line => line.startsWith('data:'))!.slice(5).trim() : text);
      assert.equal(decoded.result.isError, true, text);
      assert.equal(decoded.result.structuredContent.code, 'conflict', text);
      assert.deepEqual(JSON.parse(decoded.result.content[0].text), decoded.result.structuredContent);
    }
  } finally { await handler.close(); }
});
