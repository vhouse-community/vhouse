import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';

const readJson = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const plugin = readJson('plugins/vhouse/plugin.json');
const serverManifest = readJson('plugins/vhouse/mcp.json');
const extension = plugin.extensions['com.openai'];
const skill = readJson('skills/vhouse/manifest.json');
const sha256 = (data: Buffer) => createHash('sha256').update(data).digest('hex');
const script = 'scripts/package-vhouse-plugin.py';

test('plugin uses stable remote MCP and least-privilege dynamic OAuth without embedded credentials', () => {
  assert.equal(plugin.$schema, 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json');
  assert.deepEqual(Object.keys(plugin.extensions), ['com.openai']);
  assert.deepEqual(serverManifest, {
    $schema: 'https://agent-plugins.org/schemas/1.0.0/mcp.schema.json',
    mcpServers: {
      vhouse: {
        type: skill.server.transport,
        url: skill.server.url,
        extensions: {
          'com.openai': {
            auth: {
              type: 'oauth',
              authorizationUrl: 'https://vhouse.org/api/oauth/auth',
              tokenUrl: 'https://vhouse.org/api/oauth/token',
              registrationUrl: 'https://vhouse.org/api/oauth/reg',
              client: { mode: 'dcr' },
              authorizationServerBase: 'https://vhouse.org/api/oauth',
              resource: 'https://vhouse.org/api/mcp',
              baseScopes: ['vhouse:manage'],
              defaultScopes: ['offline_access'],
            },
          },
        },
      },
    },
  });
  assert.equal(skill.server.url, 'https://vhouse.org/api/mcp');
});

test('directory copy, safe starter prompts and all eight review cases match the current member-tool reference', () => {
  const listing = extension.interface;
  assert.equal(listing.displayName, 'V-House');
  assert.equal(listing.websiteURL, 'https://vhouse.org');
  assert.equal(listing.category, 'Developer Tools');
  assert.ok(listing.shortDescription.length <= 30);
  assert.ok(listing.longDescription.length <= 4000);
  assert.equal(listing.defaultPrompt.length, 3);
  assert.equal(new Set(listing.defaultPrompt).size, 3);
  assert.ok(listing.defaultPrompt.every((prompt: string) => prompt.length <= 128));
  const translations = extension.publication.translations;
  assert.deepEqual(Object.keys(translations).sort(), ['fa-IR', 'ru-RU']);
  for (const translation of Object.values(translations) as { subtitle: string; description: string }[]) {
    assert.ok(translation.subtitle.length <= 30 && translation.description.length <= 4000);
  }
  assert.match(translations['fa-IR'].description, /[؀-ۿ]/u);
  assert.match(translations['ru-RU'].description, /[А-Яа-я]/u);

  const { positive, negative } = extension.review.test_cases;
  assert.equal(positive.length, 5);
  assert.equal(negative.length, 3);
  const reference = readFileSync('skills/vhouse/references/tools-member.md', 'utf8');
  for (const scenario of positive) {
    assert.ok(scenario.description && scenario.prompt && scenario.expected_behavior);
    for (const tool of scenario.tools_triggered.split(', ')) {
      assert.ok(reference.includes('## `' + tool + '`'), 'Tool absent from skill: ' + tool);
      assert.match(tool, /^(search_|list_|read_|prepare_)/);
    }
  }
  for (const scenario of negative) {
    assert.ok(scenario.description && scenario.prompt && scenario.expected_behavior);
    assert.equal(scenario.tools_triggered, undefined);
  }
});

test('review ZIP is deterministic and contains only the current canonical English skill and existing brand asset', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vhouse-plugin-test-'));
  try {
    const first = join(dir, 'first.zip');
    const second = join(dir, 'second.zip');
    for (const output of [first, second]) execFileSync('python3', [script, '--output', output]);
    assert.deepEqual(readFileSync(first), readFileSync(second));
    const hashes = JSON.parse(execFileSync('python3', ['-c',
      'import hashlib,json,sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); print(json.dumps({p:hashlib.sha256(z.read(p)).hexdigest() for p in z.namelist()}))',
      first], { encoding: 'utf8' }));
    const expected: Record<string, string> = {
      'plugin.json': 'plugins/vhouse/plugin.json',
      'mcp.json': 'plugins/vhouse/mcp.json',
      'assets/icon.png': 'apps/web/public/pwa/icon-any-192.png',
    };
    for (const file of skill.bundle) expected['skills/vhouse/' + file] = 'skills/vhouse/' + file;
    assert.deepEqual(Object.keys(hashes).sort(), Object.keys(expected).sort());
    for (const [entry, path] of Object.entries(expected)) assert.equal(hashes[entry], sha256(readFileSync(path)), entry);
    assert.equal(extension.interface.logo, './assets/icon.png');
    assert.equal(extension.interface.composerIcon, './assets/icon.png');
    const icon = readFileSync(expected['assets/icon.png']);
    assert.equal(icon.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(icon.readUInt32BE(16), 192);
    assert.equal(icon.readUInt32BE(20), 192);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('submission preflight does not produce an archive while legal or demo URLs are missing', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vhouse-plugin-submit-'));
  try {
    const output = join(dir, 'submission.zip');
    const result = spawnSync('python3', [script, '--submission', '--output', output], { encoding: 'utf8' });
    const missing = ['supportURL', 'privacyPolicyURL', 'termsOfServiceURL'].filter(key => !extension.interface[key]);
    if (!extension.review.demo_recording_url) missing.push('demo_recording_url');
    if (missing.length) {
      assert.notEqual(result.status, 0);
      for (const field of missing) assert.ok(result.stderr.includes(field), 'Missing gate: ' + field);
      assert.equal(existsSync(output), false);
    } else {
      assert.equal(result.status, 0, result.stderr);
      assert.ok(existsSync(output));
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('package builder refuses a stale or modified canonical skill instead of shipping it', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vhouse-plugin-tamper-'));
  try {
    for (const path of [script, 'plugins/vhouse', 'skills/vhouse', 'apps/api/src/mcp-community-tools.ts', 'apps/web/public/pwa/icon-any-192.png']) {
      const destination = join(dir, path);
      mkdirSync(dirname(destination), { recursive: true });
      cpSync(path, destination, { recursive: true });
    }
    const output = join(dir, 'tampered.zip');
    const run = () => spawnSync('python3', [join(dir, script), '--output', output], { encoding: 'utf8' });
    const manifestPath = join(dir, 'skills/vhouse/manifest.json');
    const original = readFileSync(manifestPath);
    writeFileSync(manifestPath, Buffer.concat([original, Buffer.from(' ')]));
    const stale = run();
    assert.notEqual(stale.status, 0);
    assert.match(stale.stderr, /advertised digest/);
    assert.equal(existsSync(output), false);
    writeFileSync(manifestPath, original);
    writeFileSync(join(dir, 'skills/vhouse/SKILL.md'), 'modified skill');
    const modified = run();
    assert.notEqual(modified.status, 0);
    assert.match(modified.stderr, /Skill digest mismatch: SKILL.md/);
    assert.equal(existsSync(output), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
