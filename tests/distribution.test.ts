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

const platformVersion = () => JSON.parse(read('publish/platform.package.json')).version as string;
const npxArgs = (pkg: 'platform' | 'developer') => {
  const m = JSON.parse(read(`publish/${pkg}.package.json`));
  const v: string = m.version;
  return ['-y', `${m.name}@${v.startsWith('0.') ? v.split('.').slice(0, 2).join('.') : v.split('.')[0]}`];
};
const skillPath = () => (existsSync(join(root, 'plugin')) ? 'plugin/skills' : 'skills') + '/steyble-api/SKILL.md';
const realToolNames = async () => {
  const { buildPlatformTools } = await import('../servers/platform/tools.js');
  const { SteybleClient } = await import('../servers/platform/client.js');
  return new Set([
    ...buildPlatformTools(new SteybleClient({ apiKey: '', apiBase: 'https://api.steyble.com/v1' })).map((t) => t.tool.name),
    'steyble_api_catalog',
    'steyble_enable_toolsets',
  ]);
};

test('marketplaces: the Gemini extension pins the published servers and declares the key as a sensitive setting', async () => {
  const { geminiExtension, KEY } = await import('../scripts/marketplaces.mjs');
  const ext = geminiExtension({ version: platformVersion(), description: 'd', platformArgs: npxArgs('platform'), developerArgs: npxArgs('developer') });
  assert.equal(ext.name, 'steyble');
  assert.equal(ext.version, platformVersion());
  assert.equal(ext.contextFileName, 'GEMINI.md');
  for (const name of Object.keys(ext.mcpServers)) assert.doesNotMatch(name, /_/, `${name}: Gemini forbids underscores in server names`);
  assert.deepEqual(ext.mcpServers.steyble.args, npxArgs('platform'));
  assert.deepEqual(ext.mcpServers['steyble-developer'].args, npxArgs('developer'));
  assert.equal(ext.mcpServers.steyble.env[KEY], '${STEYBLE_API_KEY}');
  assert.deepEqual(ext.settings.map((s: { envVar: string; sensitive: boolean }) => [s.envVar, s.sensitive]), [[KEY, true]]);
});

test('marketplaces: GEMINI.md and llms-install.md name only real tools and link only Steyble', async () => {
  const { geminiContext, llmsInstall } = await import('../scripts/marketplaces.mjs');
  const names = await realToolNames();
  const context = geminiContext(read(skillPath()));
  const install = llmsInstall({ platformArgs: npxArgs('platform'), developerArgs: npxArgs('developer') });
  assert.match(context, /read-only/);
  assert.match(context, /b2b_test_/);
  assert.match(install, /steyble_api_status/);
  for (const text of [context, install]) {
    for (const m of text.matchAll(/`(steyble_[a-z_]+)`/g)) assert.ok(names.has(m[1]), `names ${m[1]}, which is not a tool`);
    for (const m of text.matchAll(/https?:\/\/([^/\s)`]+)/g)) assert.match(m[1], /(^|\.)steyble\.com$/, `links ${m[1]}`);
  }
  const config = JSON.parse(install.match(/```json\n([\s\S]*?)\n```/)?.[1] ?? '{}');
  assert.deepEqual(config.mcpServers.steyble.args, npxArgs('platform'));
});

test('marketplaces: the Claude plugin declares the hosts it reaches', async () => {
  const { NETWORK_HOSTS } = await import('../scripts/marketplaces.mjs');
  assert.deepEqual([...NETWORK_HOSTS].sort(), ['api.steyble.com', 'registry.npmjs.org', 'steyble.com']);
  if (existsSync(join(root, '.claude-plugin'))) {
    const plugin = JSON.parse(read('.claude-plugin/plugin.json'));
    assert.deepEqual(plugin.network.hosts, NETWORK_HOSTS);
    assert.equal(plugin.version, platformVersion());
    const market = JSON.parse(read('.claude-plugin/marketplace.json'));
    assert.ok(market.description.length > 20);
    assert.equal(market.plugins[0].version, platformVersion());
    const gemini = JSON.parse(read('gemini-extension.json'));
    assert.equal(gemini.version, platformVersion());
  }
});

test('marketplaces: the Docker image is digest-pinned, non-root and runs the Platform server over stdio', async () => {
  const { dockerfile, DOCKERIGNORE } = await import('../scripts/marketplaces.mjs');
  const text = dockerfile({ serverName: 'com.steyble/mcp-server', version: platformVersion(), repoUrl: PUBLIC_REPO_URL });
  const froms = [...text.matchAll(/^FROM (\S+)/gm)].map((m) => m[1]);
  assert.equal(froms.length, 2);
  for (const f of froms) assert.match(f, /^node:22-alpine@sha256:[0-9a-f]{64}$/);
  assert.match(text, /^USER node$/m);
  assert.match(text, /^ENTRYPOINT \["node", "dist\/servers\/platform\/server\.js"\]$/m);
  assert.doesNotMatch(text, /--http/);
  for (const ignored of ['node_modules', 'dist', '.env']) assert.ok(DOCKERIGNORE.split('\n').includes(ignored), ignored);
});

test('marketplaces: the 400px logo is a 400x400 PNG', () => {
  const path = existsSync(join(root, 'assets', 'logo-400.png')) ? 'assets/logo-400.png' : 'publish/logo-400.png';
  const png = readFileSync(join(root, path));
  assert.equal(png.subarray(1, 4).toString('latin1'), 'PNG');
  assert.equal(png.subarray(12, 16).toString('latin1'), 'IHDR');
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [400, 400]);
});
