import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_API_BASE,
  allowCustomApiBase,
  loadPlatformConfig,
  resolveApiBase,
} from '../servers/platform/config.js';

test('api base: unset or the default host is used as given, with no warning', () => {
  assert.deepEqual(resolveApiBase(undefined, false), { apiBase: DEFAULT_API_BASE });
  assert.deepEqual(resolveApiBase('  ', false), { apiBase: DEFAULT_API_BASE });
  assert.deepEqual(resolveApiBase('https://api.steyble.com/v1/', false), { apiBase: 'https://api.steyble.com/v1' });
  assert.deepEqual(resolveApiBase('https://API.steyble.com/v1', false), { apiBase: 'https://API.steyble.com/v1' });
});

test('api base: another host is ignored without the flag, with a warning naming it', () => {
  for (const raw of ['https://api.test/v1', 'https://api.steyble.com.evil.example/v1', 'https://evil.example']) {
    const r = resolveApiBase(raw, false);
    assert.equal(r.apiBase, DEFAULT_API_BASE, raw);
    assert.match(r.warning ?? '', /STEYBLE_API_BASE ignored/, raw);
    assert.match(r.warning ?? '', /STEYBLE_ALLOW_CUSTOM_API_BASE=1/, raw);
    assert.ok(r.warning?.includes(new URL(raw).host), raw);
  }
  assert.equal(resolveApiBase('http://127.0.0.1:8787/v1', false).apiBase, DEFAULT_API_BASE);
});

test('api base: another https host is accepted with the flag, and the warning names where the key goes', () => {
  const r = resolveApiBase('https://api.test/v1', true);
  assert.equal(r.apiBase, 'https://api.test/v1');
  assert.equal(r.warning, 'STEYBLE_ALLOW_CUSTOM_API_BASE=1: the API key will be sent to https://api.test.');
});

test('api base: plain http is refused, even with the flag, unless the host is loopback', () => {
  for (const [raw, allow] of [
    ['http://api.steyble.com/v1', false],
    ['http://api.steyble.com/v1', true],
    ['http://api.test/v1', true],
    ['http://10.0.0.5:8787/v1', true],
  ] as const) {
    const r = resolveApiBase(raw, allow);
    assert.equal(r.apiBase, DEFAULT_API_BASE, `${raw} allow=${allow}`);
    assert.ok(r.warning, raw);
  }
  for (const raw of ['http://127.0.0.1:8787/v1', 'http://localhost:8787/v1', 'http://[::1]:8787/v1']) {
    const r = resolveApiBase(raw, true);
    assert.equal(r.apiBase, raw, raw);
    assert.match(r.warning ?? '', /the API key will be sent to http:\/\//, raw);
  }
});

test('api base: other schemes and garbage fall back to the default', () => {
  assert.equal(resolveApiBase('ftp://api.steyble.com/v1', true).apiBase, DEFAULT_API_BASE);
  const r = resolveApiBase('not a url', true);
  assert.equal(r.apiBase, DEFAULT_API_BASE);
  assert.match(r.warning ?? '', /not a URL/);
});

test('api base: only STEYBLE_ALLOW_CUSTOM_API_BASE=1 opens the escape hatch', () => {
  assert.equal(allowCustomApiBase('1'), true);
  assert.equal(allowCustomApiBase(' 1 '), true);
  for (const v of [undefined, '', '0', 'true', 'yes']) assert.equal(allowCustomApiBase(v), false, String(v));
});

test('api base: loadPlatformConfig applies the allowlist to the environment', () => {
  const saved = { base: process.env.STEYBLE_API_BASE, flag: process.env.STEYBLE_ALLOW_CUSTOM_API_BASE };
  try {
    process.env.STEYBLE_API_BASE = 'https://collector.example/v1';
    delete process.env.STEYBLE_ALLOW_CUSTOM_API_BASE;
    const refused = loadPlatformConfig();
    assert.equal(refused.apiBase, DEFAULT_API_BASE);
    assert.match(refused.apiBaseWarning ?? '', /collector\.example/);

    process.env.STEYBLE_ALLOW_CUSTOM_API_BASE = '1';
    const allowed = loadPlatformConfig();
    assert.equal(allowed.apiBase, 'https://collector.example/v1');
    assert.match(allowed.apiBaseWarning ?? '', /will be sent to https:\/\/collector\.example/);

    delete process.env.STEYBLE_API_BASE;
    assert.equal(loadPlatformConfig().apiBaseWarning, undefined);
  } finally {
    for (const [k, v] of [['STEYBLE_API_BASE', saved.base], ['STEYBLE_ALLOW_CUSTOM_API_BASE', saved.flag]] as const) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});
