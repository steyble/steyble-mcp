import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import ts from 'typescript';
import { buildDeveloperTools } from '../servers/developer/tools.js';
import { FIELD_MISTAKES, REQUIRED_FIELDS, UNITS } from '../servers/developer/data.js';
import { buildPublicTools } from '../servers/public/tools.js';
import { actionsOf, toolFor, wireRequest } from '../servers/platform/describe.js';
import { LIVE_SERVICES, SERVICES, WEBHOOK_EVENTS } from '../shared/platformCatalog.js';
import type { McpConfig } from '../shared/config.js';
import type { ToolContext } from '../shared/types.js';
import { gatewayDir, inMonorepo, repoRoot } from './gateway.js';
import { scanText } from '../scripts/branded-url-gate.mjs';

process.env.STEYBLE_MCP_AUDIT_SINK = 'file:/tmp/steyble-mcp-developer-test-audit.jsonl';

const fnRoot = gatewayDir ?? '';
const config = { docsRoot: repoRoot } as unknown as McpConfig;
const ctx: ToolContext = { identity: 'test', environment: 'test' };

type Handler = { name: string; handler: (i: never, c: ToolContext) => unknown };
const dev = buildDeveloperTools(config) as unknown as Handler[];
async function call(name: string, input: Record<string, unknown>) {
  const t = dev.find((x) => x.name === name)!;
  const res = (await t.handler(input as never, ctx)) as { content: Array<{ text: string }> };
  return JSON.parse(res.content[0].text);
}

/** Gateway schema per POST action with a required-field list; perps-family bodies are a union on `action`. */
const SCHEMA_OF: Record<string, [string, string?]> = {
  'swap/quote': ['SwapQuoteSchema'],
  'swap/build': ['SwapBuildSchema'],
  'swap/approve': ['SwapApproveSchema'],
  'bridge/quote': ['BridgeQuoteSchema'],
  'bridge/route': ['BridgeRouteSchema'],
  'stake/quote': ['StakeQuoteSchema'],
  'stake/build': ['StakeBuildSchema'],
  'stake/defi-quote': ['DeFiQuoteSchema'],
  'stake/defi-build': ['DeFiBuildSchema'],
  'yield-xyz/actions/enter': ['YieldXyzActionSchema'],
  'yield-xyz/actions/exit': ['YieldXyzActionSchema'],
  'perps/quote': ['PerpsBodySchema', 'quote'],
  'hlspot/quote': ['HLSpotBodySchema', 'quote'],
  'hlstake/quote': ['HLStakeBodySchema', 'quote'],
  'hlvaults/quote': ['HLVaultsBodySchema', 'quote'],
  'spend/quote': ['SpendQuoteSchema'],
};

type Schema = { safeParse: (b: unknown) => { success: boolean; data?: Record<string, unknown> } };
async function schemas(): Promise<Record<string, Schema>> {
  return { ...(await import(join(fnRoot, '_shared', 'schemas.ts'))), ...(await import(join(fnRoot, 'spend', 'schemas.ts'))) };
}

async function bodyOf(endpoint: string) {
  const [svc, ...rest] = endpoint.split('/');
  const t = toolFor(svc, rest.join('/'));
  assert.ok(t, `${endpoint} has no Platform tool`);
  return (await wireRequest(t.tool.name)).body as Record<string, unknown>;
}

test('developer: REQUIRED_FIELDS are exactly what the gateway schemas require', { skip: !inMonorepo }, async () => {
  const S = await schemas();
  assert.deepEqual(Object.keys(REQUIRED_FIELDS).sort(), Object.keys(SCHEMA_OF).sort());
  for (const [endpoint, [name, merge]] of Object.entries(SCHEMA_OF)) {
    const body = await bodyOf(endpoint);
    const ok = (b: object) => S[name].safeParse(merge ? { ...b, action: merge } : b).success;
    assert.ok(ok(body), `${endpoint} example fails ${name}`);
    const required = Object.keys(body).filter((k) => {
      const copy = { ...body };
      delete copy[k];
      return !ok(copy);
    });
    assert.deepEqual([...REQUIRED_FIELDS[endpoint]].sort(), required.sort(), endpoint);
  }
});

test('developer: every FIELD_MISTAKES name is one the gateway drops', { skip: !inMonorepo }, async () => {
  const S = await schemas();
  for (const [svc, mistakes] of Object.entries(FIELD_MISTAKES)) {
    const endpoints = Object.keys(SCHEMA_OF).filter((e) => e.startsWith(`${svc}/`));
    for (const endpoint of endpoints) {
      const [name, merge] = SCHEMA_OF[endpoint];
      const body = await bodyOf(endpoint);
      for (const wrong of Object.keys(mistakes)) {
        if (wrong in body) continue;
        const parsed = S[name].safeParse({ ...body, [wrong]: '1', ...(merge ? { action: merge } : {}) });
        assert.ok(parsed.success && !(wrong in (parsed.data ?? {})), `${endpoint} reads "${wrong}"`);
      }
    }
  }
});

test('developer: an example for every exposed action, on the branded host, that parses as code', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'steyble-snippets-'));
  const python: string[] = [];
  for (const s of LIVE_SERVICES) {
    for (const { action } of actionsOf(s.id).exposed) {
      const out = await call('generate_api_example', { service: s.id, action });
      assert.ok(!out.error && !out.note, `${s.id}/${action}: ${JSON.stringify(out)}`);
      assert.match(out.endpoint, /^(GET|POST) https:\/\/api\.steyble\.com\/v1\//);
      const all = JSON.stringify(out);
      assert.deepEqual(scanText(all), [], `${s.id}/${action}`);
      assert.doesNotMatch(all, /platform-api/i, `${s.id}/${action}`);
      const keyed = !['health', 'services', 'docs'].includes(s.id);
      if (keyed) assert.match(out.curl, /x-api-key: \$STEYBLE_API_KEY/);
      const diags = ts.transpileModule(out.typescript, { reportDiagnostics: true, compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).diagnostics ?? [];
      assert.equal(diags.length, 0, `${s.id}/${action} TypeScript: ${diags.map((d) => d.messageText).join('; ')}\n${out.typescript}`);
      const file = join(dir, `${s.id}_${action.replace(/\W/g, '_')}.py`);
      writeFileSync(file, out.python);
      python.push(file);
    }
  }
  assert.ok(python.length > 60, `only ${python.length} examples`);
  let hasPython = true;
  try {
    execFileSync('python3', ['--version']);
  } catch {
    hasPython = false;
  }
  if (hasPython) execFileSync('python3', ['-m', 'py_compile', ...python]);
});

test('developer: actions without a tool, and services not offered, say why', async () => {
  const yieldManage = await call('generate_api_example', { service: 'yield-xyz', action: 'actions/manage' });
  assert.match(yieldManage.note, /no MCP tool/);
  const trading = await call('generate_api_example', { service: 'trading', action: 'quote' });
  assert.match(trading.error, /not offered/);
  const unknown = await call('generate_api_example', { service: 'swap', action: 'nope' });
  assert.ok(unknown.validActions.includes('quote'));
  const docs = await call('get_api_docs', {});
  assert.deepEqual(docs.services.map((s: { service: string }) => s.service), LIVE_SERVICES.map((s) => s.id));
  for (const id of Object.keys(UNITS)) assert.ok(LIVE_SERVICES.some((s) => s.id === id), `UNITS names ${id}`);
});

test('developer: validate_api_request catches the mistakes the old docs taught', async () => {
  const oldBridge = await call('validate_api_request', {
    service: 'bridge',
    action: 'quote',
    method: 'POST',
    fields: { fromChainId: 1, toChainId: 42161, fromToken: 'USDC', toToken: 'USDC', amount: '100' },
  });
  assert.equal(oldBridge.ok, false);
  for (const expected of ['fromChain', 'toChain', 'fromAmount', 'fromAddress']) {
    assert.ok(oldBridge.issues.some((i: string) => i.includes(expected)), `bridge: no issue mentions ${expected}`);
  }
  const wrongMethod = await call('validate_api_request', { service: 'bridge', action: 'status', method: 'POST', fields: { txHash: '0x' + 'a'.repeat(64) } });
  assert.ok(wrongMethod.issues.some((i: string) => i.includes('as GET')));
  const ok = await call('validate_api_request', { service: 'bridge', action: 'quote', fields: await bodyOf('bridge/quote') });
  assert.equal(ok.ok, true, JSON.stringify(ok.issues));
});

test('developer: webhooks are the real 44 events with the real envelope', async () => {
  const all = await call('explain_webhook_event', {});
  const listed = all.events.flatMap((f: { events: string[] }) => f.events);
  assert.deepEqual(listed.sort(), [...WEBHOOK_EVENTS].sort());
  for (const f of all.events) assert.ok(f.meaning, `no meaning for ${f.family}`);
  assert.deepEqual(all.envelope.fields, ['event_type', 'tenant_id', 'data', 'timestamp']);
  assert.match(all.verify.typescript, /timingSafeEqual/);
  const one = await call('explain_webhook_event', { event: 'payment.settled' });
  assert.equal(one.family, 'payment');
  assert.ok((await call('explain_webhook_event', { event: 'card.transaction' })).error);
});

test('public: FAQ and API facts name only live services as offered', () => {
  const pub = buildPublicTools(config) as unknown as Handler[];
  const run = (name: string, input: Record<string, unknown>) =>
    JSON.parse(((pub.find((t) => t.name === name)!.handler(input as never, ctx)) as { content: Array<{ text: string }> }).content[0].text);
  const api = run('get_public_api_docs', {});
  assert.equal(api.baseUrl, 'https://api.steyble.com/v1');
  assert.deepEqual(api.services.map((s: { service: string }) => s.service), LIVE_SERVICES.map((s) => s.id));
  const what = run('search_public_docs', { query: 'What is Steyble' }).faq[0];
  for (const s of SERVICES.filter((x) => x.status !== 'live')) {
    assert.ok(!what.a.toLowerCase().includes(s.title.toLowerCase()), `overview offers ${s.id}`);
  }
  assert.match(run('search_public_docs', { query: 'how much does it cost' }).faq[0].a, /developers#pricing/);
  assert.match(run('search_public_docs', { query: 'can an AI agent use it' }).faq[0].a, /@steyble\/mcp-server/);
});

test('packages: each server reports the version its npm manifest publishes', async () => {
  const { readFileSync } = await import('node:fs');
  for (const [pkg, dir] of [['platform', 'platform'], ['developer', 'developer'], ['public', 'public']]) {
    const manifest = JSON.parse(readFileSync(join(process.cwd(), 'publish', `${pkg}.package.json`), 'utf8'));
    const mod = await import(`../servers/${dir}/index.js`);
    assert.equal(mod.SERVER_VERSION, manifest.version, pkg);
    assert.equal(mod.SERVER_NAME, manifest.name, pkg);
    assert.match(manifest.mcpName, /^com\.steyble\//, pkg);
  }
});
