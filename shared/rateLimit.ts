/**
 * In-memory token-bucket rate limiter, keyed by identity+tool. Riskier tools (higher sensitivity, any write) get
 * smaller buckets.
 */

import type { Sensitivity, Mutation } from './classification.js';

interface Bucket {
  tokens: number;
  lastRefill: number;
}

const buckets = new Map<string, Bucket>();

/** Per-minute limits by sensitivity; writes are stricter. */
export function limitFor(sensitivity: Sensitivity, mutation: Mutation): number {
  if (mutation === 'write' || mutation === 'destructive') return 3;
  if (mutation === 'propose') return 6;
  switch (sensitivity) {
    case 'low':
      return 60;
    case 'medium':
      return 20;
    case 'high':
      return 6;
    case 'critical':
      return 6;
  }
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  limitPerMin: number;
}

export function checkRateLimit(
  key: string,
  limitPerMin: number,
  now: number = Date.now(),
): RateLimitResult {
  const refillRatePerMs = limitPerMin / 60_000;
  let bucket = buckets.get(key);
  if (!bucket) {
    bucket = { tokens: limitPerMin, lastRefill: now };
    buckets.set(key, bucket);
  }

  const elapsed = now - bucket.lastRefill;
  bucket.tokens = Math.min(limitPerMin, bucket.tokens + elapsed * refillRatePerMs);
  bucket.lastRefill = now;

  if (bucket.tokens >= 1) {
    bucket.tokens -= 1;
    return { allowed: true, remaining: Math.floor(bucket.tokens), limitPerMin };
  }
  return { allowed: false, remaining: 0, limitPerMin };
}

/** Test helper — clears all buckets. */
export function _resetRateLimiter(): void {
  buckets.clear();
}
