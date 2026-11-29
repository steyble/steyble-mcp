#!/usr/bin/env node
/**
 * Branded-URL gate for everything published (the npm packages and the public mirror).
 *
 * Nothing public may name the backend: not its name or host, no edge-function path and no project ref; nor the
 * internal GitHub account. Every public URL is on steyble.com. This file is itself exported, so it holds SHA-256
 * digests of the names and the refs, and a pattern for the path, never the words.
 *
 * Usage: node scripts/branded-url-gate.mjs <dir> [<dir> ...]   (exit 1 on any finding)
 */

import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const REF_DIGESTS = new Set([
  '50cf28747b5cd0442ad882d38a78ed96dbffbf48682640ca9b0ba29093434e68',
  'f8618317a3a7cc3e9ec18a31be044755350d5832e080f454ad1288a2e73e2115',
  'a4490476dc8e52b5f622df3dd7c42b54faba02d0050f3e4145221adf4a1821bc',
]);

/** Words nothing public may contain, by length: the backend's name, and the internal GitHub account. */
const NAME_DIGESTS = new Map([
  [8, new Map([['4d7594e57f7d03f35ede2d316cda4cdb7df66b28963738e836a2f16d9fc9eb4d', 'backend name']])],
  [9, new Map([['fb84ab01bd23471f59fa7d4dce8f0ce94259ca435d3fb7f857d97bae3f133b18', 'internal account']])],
]);

const digest = (s) => createHash('sha256').update(s).digest('hex');

const HOST_PATTERNS = [{ name: 'edge-function path', re: /\/functions\/v1\b/g }];

const SKIP_DIRS = new Set(['node_modules', '.git']);
const TEXT_EXT = /\.(?:[cm]?[jt]s|json|md|ya?ml|txt|html|d\.ts|map)$/i;

function* walk(dir) {
  for (const entry of readdirSync(dir)) {
    if (SKIP_DIRS.has(entry)) continue;
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) yield* walk(full);
    else if (TEXT_EXT.test(entry) || entry === 'LICENSE') yield full;
  }
}

export function scanText(text) {
  const findings = [];
  for (const { name, re } of HOST_PATTERNS) {
    for (const m of text.matchAll(re)) findings.push({ kind: name, index: m.index ?? 0 });
  }
  for (const [len, names] of NAME_DIGESTS) {
    for (const m of text.matchAll(new RegExp(`(?=([a-z]{${len}}))`, 'gi'))) {
      const kind = names.get(digest(m[1].toLowerCase()));
      if (kind) findings.push({ kind, index: m.index ?? 0 });
    }
  }
  for (const m of text.matchAll(/\b[a-z]{20}\b/g)) {
    if (REF_DIGESTS.has(digest(m[0]))) {
      findings.push({ kind: 'project ref', index: m.index ?? 0 });
    }
  }
  return findings;
}

export function scanDirs(dirs) {
  const findings = [];
  for (const dir of dirs) {
    for (const file of walk(dir)) {
      const text = readFileSync(file, 'utf8');
      for (const f of scanText(text)) {
        const line = text.slice(0, f.index).split('\n').length;
        findings.push({ file: relative(process.cwd(), file), line, kind: f.kind });
      }
    }
  }
  return findings;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dirs = process.argv.slice(2);
  if (dirs.length === 0) {
    console.error('Usage: node scripts/branded-url-gate.mjs <dir> [<dir> ...]');
    process.exit(2);
  }
  const findings = scanDirs(dirs);
  if (findings.length > 0) {
    for (const f of findings) console.error(`❌ ${f.file}:${f.line} — ${f.kind}`);
    console.error(`Branded-URL gate: ${findings.length} finding(s). Public output must use api.steyble.com only.`);
    process.exit(1);
  }
  console.log(`✅ Branded-URL gate: no backend name, internal account, host, path or project ref in ${dirs.join(', ')}`);
}
