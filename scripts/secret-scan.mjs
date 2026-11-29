#!/usr/bin/env node
/**
 * CI secret-scan over built artifacts (and source).
 * Fails (exit 1) if any high-signal secret pattern is found.
 *
 * Patterns mirror shared/sanitize.ts. This is a defense-in-depth gate so a
 * secret can never ship inside a published MCP package.
 *
 * Usage: node scripts/secret-scan.mjs [dir ...]   (defaults to dist + servers + shared + security)
 */

import { readdirSync, statSync, readFileSync, existsSync } from 'node:fs';
import { join, extname } from 'node:path';

const DEFAULT_TARGETS = ['dist', 'servers', 'shared', 'security', 'scripts'];
const SCAN_EXT = new Set(['.js', '.mjs', '.cjs', '.json', '.ts', '.map']);

const PATTERNS = [
  { name: 'steyble-live-key', re: /\b(?:sk|b2b)_live_[A-Za-z0-9]{16,}\b/ },
  { name: 'evm-private-key', re: /\b0x[0-9a-fA-F]{64}\b/ },
  { name: 'jwt', re: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/ },
  { name: 'pem-private-key', re: /-----BEGIN[A-Z ]*PRIVATE KEY-----/ },
  { name: 'service-role-assignment', re: /\b(?:[A-Z0-9]+_)*SERVICE_ROLE[_A-Z]*\s*[:=]\s*['"]?[A-Za-z0-9._-]{8,}/ },
  { name: 'backend-secret', re: /\bsb_secret_[A-Za-z0-9]{8,}\b/ },
  { name: 'share-encryption-key', re: /MPC_SHARE_ENCRYPTION_KEY\s*[:=]\s*['"]?[A-Za-z0-9._-]{8,}/ },
  { name: 'aws-access-key', re: /\bAKIA[0-9A-Z]{16}\b/ },
];

// Allowlist: known-safe placeholders so the scan does not flag examples/docs.
const ALLOW_SUBSTRINGS = [
  'b2b_live_your_key_here',
  'b2b_live_test',
  'b2b_live_xxxx',
  'sk_live_xxxx',
];

function walk(dir, out) {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry.startsWith('.')) continue;
    const full = join(dir, entry);
    const s = statSync(full);
    if (s.isDirectory()) walk(full, out);
    else if (SCAN_EXT.has(extname(full))) out.push(full);
  }
}

const targets = process.argv.slice(2).length ? process.argv.slice(2) : DEFAULT_TARGETS;
const files = [];
for (const t of targets) walk(t, files);

const findings = [];
for (const file of files) {
  let content;
  try {
    content = readFileSync(file, 'utf8');
  } catch {
    continue;
  }
  const lines = content.split('\n');
  lines.forEach((line, i) => {
    if (ALLOW_SUBSTRINGS.some((a) => line.includes(a))) return;
    for (const { name, re } of PATTERNS) {
      if (re.test(line)) {
        findings.push({ file, line: i + 1, pattern: name, sample: line.trim().slice(0, 80) });
      }
    }
  });
}

if (findings.length > 0) {
  console.error(`\n❌ secret-scan: ${findings.length} potential secret(s) found:\n`);
  for (const f of findings) {
    console.error(`  ${f.file}:${f.line} [${f.pattern}] ${f.sample}`);
  }
  console.error('\nIf this is a false positive, add a safe placeholder to ALLOW_SUBSTRINGS or remove the value.');
  process.exit(1);
}

console.log(`✅ secret-scan: scanned ${files.length} files, no secrets found.`);
