import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PUBLIC_REPO_URL } from '../scripts/public-repo.mjs';

const root = process.cwd();
const read = (p: string) => readFileSync(join(root, p), 'utf8');
const PACKAGES = ['platform', 'developer', 'public'] as const;

test('distribution: each MCP Registry entry names the npm package it describes', () => {
  for (const pkg of PACKAGES) {
    const manifest = JSON.parse(read(`publish/${pkg}.package.json`));
    const server = JSON.parse(read(`publish/registry/${pkg}.server.json`));
    assert.equal(server.$schema, 'https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json');
    assert.equal(server.name, manifest.mcpName, `${pkg}: server.json name must equal the npm mcpName`);
    assert.match(server.name, /^com\.steyble\/[a-z0-9-]+$/);
    assert.equal(server.version, manifest.version, pkg);
    assert.ok(server.description.length <= 100, `${pkg}: registry descriptions are capped at 100 characters`);
    assert.equal(server.packages.length, 1);
    const [p] = server.packages;
    assert.equal(p.registryType, 'npm');
    assert.equal(p.identifier, manifest.name, pkg);
    assert.equal(p.version, manifest.version, pkg);
    assert.equal(p.transport.type, 'stdio');
    assert.equal(server.repository.url, manifest.repository.url.replace(/\.git$/, ''), pkg);
    assert.equal(server.repository.url, PUBLIC_REPO_URL, `${pkg}: links the public repository only`);
  }
});

test('distribution: the registry declares exactly the environment the Platform server reads', () => {
  const server = JSON.parse(read('publish/registry/platform.server.json'));
  const declared = server.packages[0].environmentVariables.map((e: { name: string }) => e.name).sort();
  const config = read('servers/platform/config.ts');
  // The API-base override and its opt-in flag are for local development against another gateway, not install configs.
  const overrides = new Set(['STEYBLE_API_BASE', 'STEYBLE_ALLOW_CUSTOM_API_BASE']);
  const read_ = [...config.matchAll(/process\.env\.([A-Z_]+)/g)].map((m) => m[1]).filter((n) => !overrides.has(n));
  assert.deepEqual(declared, [...new Set(read_)].sort());
  const key = server.packages[0].environmentVariables.find((e: { name: string }) => e.name === 'STEYBLE_API_KEY');
  assert.equal(key.isSecret, true);
  assert.equal(key.isRequired, false, 'discovery works without a key');
});

test('distribution: the plugin skill has valid Agent Skills frontmatter and names only real tools', { skip: !existsSync(join(root, 'plugin')) && !existsSync(join(root, 'skills')) }, async () => {
  const dir = existsSync(join(root, 'plugin')) ? 'plugin/skills' : 'skills';
  const skill = read(`${dir}/steyble-api/SKILL.md`);
  const fm = skill.match(/^---\n([\s\S]*?)\n---/)?.[1] ?? '';
  assert.equal(fm.match(/^name: (.*)$/m)?.[1], 'steyble-api');
  const description = fm.match(/^description: (.*)$/m)?.[1] ?? '';
  assert.ok(description.length > 50 && description.length <= 1024);
  const { buildPlatformTools } = await import('../servers/platform/tools.js');
  const { SteybleClient } = await import('../servers/platform/client.js');
  const { TOOLSET_NAMES } = await import('../servers/platform/tools.js');
  const names = new Set([
    ...buildPlatformTools(new SteybleClient({ apiKey: '', apiBase: 'https://api.steyble.com/v1' })).map((t) => t.tool.name),
    'steyble_api_catalog',
    'steyble_enable_toolsets',
  ]);
  for (const m of skill.matchAll(/`(steyble_[a-z_]+)`/g)) assert.ok(names.has(m[1]), `the skill names ${m[1]}, which is not a tool`);
  const toolsetSentence = skill.match(/needs more \(([\s\S]*?)\), call/)?.[1] ?? '';
  const named = [...toolsetSentence.matchAll(/`([a-z]+)`/g)].map((m) => m[1]);
  assert.ok(named.length >= 5, 'the skill lists the extra toolsets');
  for (const ts of named) assert.ok((TOOLSET_NAMES as readonly string[]).includes(ts), `the skill names toolset ${ts}`);
});
