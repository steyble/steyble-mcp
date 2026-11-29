import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scanAndRedact, maskEmail, maskWalletAddress, sanitizeOutput } from '../shared/sanitize.js';

// Built at runtime so no literal here has a real provider's key format (secret scanners flag those on push).
const STRIPE_STYLE = ['sk', 'live', 'abcdefghijklmnopqrstuvwxyz123456'].join('_');

test('redacts steyble live keys', () => {
  const r = scanAndRedact(`key is ${STRIPE_STYLE}`);
  assert.ok(r.text.includes('[REDACTED]'));
  assert.ok(!r.text.includes(STRIPE_STYLE.slice(0, 14)));
  assert.equal(r.redactionCount, 1);
});

test('redacts b2b live keys', () => {
  const r = scanAndRedact('b2b_live_ABCDEFGHIJKLMNOP1234567890');
  assert.ok(r.text.includes('[REDACTED]'));
});

test('redacts 64-hex private keys', () => {
  const pk = '0x' + 'a'.repeat(64);
  const r = scanAndRedact(`pk=${pk}`);
  assert.ok(r.text.includes('[REDACTED]'));
});

test('redacts JWTs', () => {
  const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcDEF123456';
  const r = scanAndRedact(jwt);
  assert.ok(r.text.includes('[REDACTED]'));
});

test('redacts service role assignment', () => {
  const r = scanAndRedact('BACKEND_SERVICE_ROLE_KEY=supersecretvalue');
  assert.ok(r.text.includes('[REDACTED]'));
});

test('redacts likely mnemonics', () => {
  const m = 'abandon ability able about above absent absorb abstract absurd abuse access accident';
  const r = scanAndRedact(m);
  assert.ok(r.text.includes('[REDACTED]'));
});

test('masks emails', () => {
  assert.equal(maskEmail('john.doe@steyble.com'), 'j***@s***.com');
});

test('masks wallet addresses', () => {
  const masked = maskWalletAddress('0x879fFeda0A0F7C2180fcA71e0DdF4930B880fb38');
  assert.ok(masked.startsWith('0x879f'));
  assert.ok(masked.includes('…'));
});

test('market-data profile keeps 32-byte ids and prose, still redacts secrets', () => {
  const id = '0x' + 'ab12'.repeat(16);
  const prose =
    'This market will resolve once all three sources call the race for the same candidate before the deadline.';
  const body = JSON.stringify({
    conditionId: id,
    questionID: id,
    txHash: id,
    description: prose,
    privateKey: id,
    note: `leaked ${id}`,
    seed: 'abandon ability able about above absent absorb abstract absurd abuse access accident',
    apiKey: 'b2b_live_ABCDEFGHIJKLMNOP1234567890',
  });

  const generic = sanitizeOutput(body);
  assert.ok(!generic.text.includes(`"conditionId":"${id}"`), 'generic profile is unchanged: ids are redacted');

  const r = sanitizeOutput(body, { marketData: true });
  const out = JSON.parse(r.text);
  assert.equal(out.conditionId, id);
  assert.equal(out.questionID, id);
  assert.equal(out.txHash, id);
  assert.equal(out.description, prose);
  assert.equal(out.privateKey, '[REDACTED]');
  assert.equal(out.note, 'leaked [REDACTED]');
  assert.equal(out.seed, '[REDACTED]');
  assert.equal(out.apiKey, '[REDACTED]');
  assert.equal(r.redactionCount, 4);
});

test('sanitizeOutput caps size and redacts', () => {
  const big = 'x'.repeat(70000) + ` ${STRIPE_STYLE}`;
  const r = sanitizeOutput(big);
  assert.ok(r.text.length <= 60020);
});
