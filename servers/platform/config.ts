/** Platform API connection config (keyed). The API key is an access key, never a secret/service-role key. */
export interface SteybleConfig {
  apiKey: string;
  /** Versioned API root, e.g. `https://api.steyble.com/v1`. */
  apiBase: string;
  /** Toolsets to register at start-up (see toolsets.ts). */
  toolsets: string[];
}

export const DEFAULT_API_BASE = 'https://api.steyble.com/v1';

/** `STEYBLE_API_BASE` is the versioned API root, the URL that `/{service}/{action}` is appended to. */
export function normalizeApiBase(raw: string | undefined): string {
  return (raw ?? '').trim().replace(/\/+$/, '') || DEFAULT_API_BASE;
}

export function parseToolsets(raw: string | undefined): string[] {
  return (raw ?? '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * Install links and plugin configs ship a placeholder for the key (`${STEYBLE_API_KEY}` a client did not expand,
 * `YOUR_STEYBLE_API_KEY`, `b2b_test_your_key`, `<key>`). Sent as a key it would only earn a 401, so it counts as
 * no key.
 */
export function normalizeApiKey(raw: string | undefined): string {
  const key = (raw ?? '').trim();
  return /^\$\{.*\}$|^<.*>$|^your[_-]|[_-]your[_-]key$/i.test(key) ? '' : key;
}

export function loadPlatformConfig(): SteybleConfig {
  return {
    apiKey: normalizeApiKey(process.env.STEYBLE_API_KEY),
    apiBase: normalizeApiBase(process.env.STEYBLE_API_BASE),
    toolsets: parseToolsets(process.env.STEYBLE_MCP_TOOLSETS),
  };
}
