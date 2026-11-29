// Copies non-TS assets into dist/ so the built package is self-contained.
import { copyFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname } from 'node:path';

const assets = [['security/policy.json', 'dist/security/policy.json']];

for (const [src, dest] of assets) {
  if (!existsSync(src)) {
    console.error(`copy-assets: missing source ${src}`);
    process.exit(1);
  }
  mkdirSync(dirname(dest), { recursive: true });
  copyFileSync(src, dest);
  console.error(`copy-assets: ${src} -> ${dest}`);
}
