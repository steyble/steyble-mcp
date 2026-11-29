#!/usr/bin/env node
/**
 * Assemble a publishable npm package for a single MCP server from the shared
 * build output. Only the subtrees the server actually needs are bundled
 * (dist/shared + dist/security + dist/servers/<pkg>, plus ALSO_SHIPS), so a
 * package carries only the public servers it runs.
 *
 * Usage:
 *   npm run build
 *   node scripts/pack-publish.mjs platform    # -> publish/build/platform/
 *   node scripts/pack-publish.mjs developer
 *   node scripts/pack-publish.mjs public
 *
 * Then:  cd publish/build/<pkg> && npm publish --access public
 */

import { existsSync, mkdirSync, rmSync, cpSync, copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { scanDirs } from './branded-url-gate.mjs';
import { PUBLIC_REPO_URL, publicRepoIsLive } from './public-repo.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const mcpRoot = join(here, '..');

const pkg = process.argv[2];
const SERVER_DIR = { platform: 'platform', developer: 'developer', public: 'public' };
/** Other server trees a package imports: the Developer server renders its examples through the Platform tools. */
const ALSO_SHIPS = { developer: ['platform'] };
if (!pkg || !SERVER_DIR[pkg]) {
  console.error('Usage: node scripts/pack-publish.mjs <platform|developer|public>');
  process.exit(1);
}

const dist = join(mcpRoot, 'dist');
if (!existsSync(dist)) {
  console.error('dist/ not found — run `npm run build` first.');
  process.exit(1);
}

const manifest = join(mcpRoot, 'publish', `${pkg}.package.json`);
const readme = join(mcpRoot, 'servers', SERVER_DIR[pkg], 'README.md');
const outDir = join(mcpRoot, 'publish', 'build', pkg);

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
// Prune: ship only what this server imports (shared security layer + itself).
for (const sub of ['shared', 'security']) {
  cpSync(join(dist, sub), join(outDir, 'dist', sub), { recursive: true });
}
for (const dir of [SERVER_DIR[pkg], ...(ALSO_SHIPS[pkg] ?? [])]) {
  cpSync(join(dist, 'servers', dir), join(outDir, 'dist', 'servers', dir), { recursive: true });
}
const pkgJson = JSON.parse(readFileSync(manifest, 'utf8'));
if (pkgJson.repository?.url !== PUBLIC_REPO_URL) {
  rmSync(outDir, { recursive: true, force: true });
  console.error(`Refusing to package: ${pkg}.package.json must link ${PUBLIC_REPO_URL}, the public repository.`);
  process.exit(1);
}
// npm shows these links on the package page: never a link that does not open.
if (!(await publicRepoIsLive())) {
  delete pkgJson.repository;
  delete pkgJson.bugs;
  console.warn(`⚠️  ${PUBLIC_REPO_URL} is not public yet (or unreachable): packaged without repository and bugs links.`);
}
writeFileSync(join(outDir, 'package.json'), JSON.stringify(pkgJson, null, 2) + '\n');
if (existsSync(readme)) copyFileSync(readme, join(outDir, 'README.md'));
const license = join(mcpRoot, 'publish', 'LICENSE');
if (existsSync(license)) copyFileSync(license, join(outDir, 'LICENSE'));

const findings = scanDirs([outDir]);
if (findings.length > 0) {
  for (const f of findings) console.error(`❌ ${f.file}:${f.line} — ${f.kind}`);
  rmSync(outDir, { recursive: true, force: true });
  console.error('Refusing to package: public output must use api.steyble.com only.');
  process.exit(1);
}

// Every relative import must resolve inside the package: load the server module (without starting a transport).
try {
  await import(pathToFileURL(join(outDir, 'dist', 'servers', SERVER_DIR[pkg], 'index.js')).href);
} catch (err) {
  rmSync(outDir, { recursive: true, force: true });
  console.error(`Refusing to package: the packaged server does not load (${err?.message ?? err}).`);
  process.exit(1);
}

const name = JSON.parse(readFileSync(manifest, 'utf8')).name;
console.log(`✅ Packaged ${name} -> ${outDir}`);
console.log(`   Publish with:  cd ${outDir} && npm publish --access public`);
