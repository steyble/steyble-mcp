import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildPlatformTools, CODE_HINTS, toResult } from '../servers/platform/tools.js';
import { selectTools } from '../servers/platform/toolsets.js';
import { SteybleClient } from '../servers/platform/client.js';
import {
  CONTACT_URL,
  DASHBOARD_URL,
  LIVE_SERVICES,
  PACKAGE_LIMIT_CODES,
  SELF_SERVE_SERVICES,
  SIGNUP_URL,
  AUTH,
} from '../shared/platformCatalog.js';
import { gatewayDir, inMonorepo, migrationsDir } from './gateway.js';

/** Routes on `/v1` that are not a service and that every key may call. */
const META = new Set(['health', 'services', 'docs', 'fee-schedule']);
const tools = buildPlatformTools(new SteybleClient({ apiKey: 'b2b_test_x', apiBase: 'https://api.steyble.com/v1' }));
const hintOf = (status: number, data: unknown) => JSON.parse(toResult({ status, data }).content[0].text).hint as string;

test('self-serve: the default tools all work with a new self-serve key', () => {
  const { active } = selectTools(tools, []);
  for (const t of tools.filter((x) => active.has(x.tool.name))) {
    for (const ep of t.endpoints) {
      const service = ep.split('/')[0];
      assert.ok(META.has(service) || SELF_SERVE_SERVICES.includes(service), `${t.tool.name} calls ${service}, which a self-serve key cannot`);
    }
  }
  const live = new Set(LIVE_SERVICES.map((s) => s.id));
  for (const s of SELF_SERVE_SERVICES) assert.ok(live.has(s), s);
});

test('self-serve: getting a key points at sign-up, not an application', () => {
  assert.ok(AUTH.howToGet.includes(SIGNUP_URL));
  assert.ok(AUTH.howToGet.includes(DASHBOARD_URL));
});

test('self-serve: errors are explained by their code', () => {
  const forbidden = hintOf(403, { error: 'Service not allowed', code: 'FORBIDDEN_SERVICE' });
  assert.ok(forbidden.includes(CONTACT_URL) && SELF_SERVE_SERVICES.every((s) => forbidden.includes(s)), forbidden);
  assert.match(hintOf(403, { code: 'KEY_MISCONFIGURED' }), /no services enabled/);
  assert.match(hintOf(403, { code: 'FEATURE_DISABLED' }), /switched off/);
  for (const code of Object.keys(PACKAGE_LIMIT_CODES)) {
    const hint = hintOf(429, { error: 'limit', code, upgrade: DASHBOARD_URL });
    assert.ok(hint.includes(DASHBOARD_URL) && hint.includes(PACKAGE_LIMIT_CODES[code]), code);
  }
  assert.match(hintOf(429, { error: 'Too many requests' }), /Retry-After/);
  assert.equal(hintOf(403, { code: 'SOMETHING_NEW' }), hintOf(403, {}), 'an unknown code falls back to the status hint');
  assert.equal(Object.keys(CODE_HINTS).length, 3 + Object.keys(PACKAGE_LIMIT_CODES).length);
});

test('self-serve: the services match what a self-serve key is given', { skip: !inMonorepo && 'backend tree not present' }, () => {
  const dir = migrationsDir ?? '';
  const defs = readdirSync(dir)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .map((f) => readFileSync(join(dir, f), 'utf8'))
    .flatMap((sql) => [...sql.matchAll(/FUNCTION public\.b2b_api_public_services\(\)[\s\S]*?ARRAY\[([^\]]*)\]/g)].map((m) => m[1]));
  assert.ok(defs.length > 0, 'b2b_api_public_services() is defined in a migration');
  const latest = [...defs.at(-1)!.matchAll(/'([a-z0-9-]+)'/g)].map((m) => m[1]).sort();
  assert.deepEqual([...SELF_SERVE_SERVICES].sort(), latest);
});

test('self-serve: package-limit codes and the upgrade link match the gateway', { skip: !inMonorepo && 'backend tree not present' }, () => {
  const src = readFileSync(join(gatewayDir ?? '', '_shared', 'b2b-package-limits.ts'), 'utf8');
  const codes = [...new Set([...src.matchAll(/'([A-Z_]+_EXCEEDED)'/g)].map((m) => m[1]))].sort();
  assert.deepEqual(Object.keys(PACKAGE_LIMIT_CODES).sort(), codes);
  assert.equal(src.match(/UPGRADE_URL = '([^']+)'/)?.[1], DASHBOARD_URL);
});
