/**
 * Safe, read-only filesystem helpers shared across servers.
 * All access is confined to a root directory (no path traversal).
 */

import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { resolve, relative, join, extname } from 'node:path';

function confined(root: string, candidate: string): boolean {
  const rel = relative(resolve(root), resolve(candidate));
  return rel === '' || (!rel.startsWith('..') && !rel.includes(`..${'/'}`));
}

/** Read a file confined to root. Returns null if missing or outside root. */
export function safeRead(root: string, relPath: string): string | null {
  const abs = resolve(root, relPath);
  if (!confined(root, abs)) return null;
  if (!existsSync(abs)) return null;
  try {
    return readFileSync(abs, 'utf8');
  } catch {
    return null;
  }
}

export function safeExists(root: string, relPath: string): boolean {
  const abs = resolve(root, relPath);
  return confined(root, abs) && existsSync(abs);
}

/** List immediate entries of a directory (names only), confined to root. */
export function listDir(root: string, relDir: string): string[] {
  const abs = resolve(root, relDir);
  if (!confined(root, abs) || !existsSync(abs)) return [];
  try {
    return readdirSync(abs).filter((n) => !n.startsWith('.'));
  } catch {
    return [];
  }
}

/** List files (relative to root) under relDir matching an optional extension. */
export function listFiles(root: string, relDir: string, ext?: string): string[] {
  const abs = resolve(root, relDir);
  if (!confined(root, abs) || !existsSync(abs)) return [];
  const out: string[] = [];
  let entries: string[];
  try {
    entries = readdirSync(abs);
  } catch {
    return [];
  }
  for (const e of entries) {
    const full = join(abs, e);
    let s;
    try {
      s = statSync(full);
    } catch {
      continue;
    }
    if (s.isFile() && (!ext || extname(full) === ext)) {
      out.push(relative(resolve(root), full));
    }
  }
  return out.sort();
}

/** True if a directory exists and is a directory, confined to root. */
export function isDir(root: string, relDir: string): boolean {
  const abs = resolve(root, relDir);
  if (!confined(root, abs) || !existsSync(abs)) return false;
  try {
    return statSync(abs).isDirectory();
  } catch {
    return false;
  }
}
