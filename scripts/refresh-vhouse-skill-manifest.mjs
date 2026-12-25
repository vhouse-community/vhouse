// Development-only release maintenance. Does not install the skill or access the network.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('..', import.meta.url));
const root = resolve(repo,'skills/vhouse');
const path = resolve(root,'manifest.json');
const manifest = JSON.parse(readFileSync(path,'utf8'));
const sha256 = data=>createHash('sha256').update(data).digest('hex');
manifest.filesSha256 = {};
for (const name of manifest.bundle) {
  if (name==='manifest.json') continue;
  if (!/^(?:SKILL\.md|references\/[a-z-]+\.md)$/.test(name)) throw new Error('Unexpected bundle filename: '+name);
  manifest.filesSha256[name] = sha256(readFileSync(resolve(root,name)));
}
const updated = JSON.stringify(manifest,null,2)+'\n';
const hash = sha256(updated);
const serverPath=resolve(repo,'apps/api/src/mcp-community-tools.ts');
const server=readFileSync(serverPath,'utf8');
if (!/const SKILL_MANIFEST_SHA256 = '[a-f0-9]{64}';/.test(server)) throw new Error('Server manifest digest declaration missing.');
const revised=server.replace(/const SKILL_MANIFEST_SHA256 = '[a-f0-9]{64}';/,"const SKILL_MANIFEST_SHA256 = '"+hash+"';");
if (process.argv.includes('--check')) {
  if (updated!==readFileSync(path,'utf8')||revised!==server) throw new Error('Skill bundle digests are stale; regenerate explicitly.');
} else {
  writeFileSync(path,updated); writeFileSync(serverPath,revised);
}
console.log('V-House skill manifest SHA-256: '+hash);
