/** Platform API connection config (keyed). The API key is an access key, never a secret/service-role key. */
export interface SteybleConfig {
  apiKey: string;
  /** Versioned API root, e.g. `https://api.steyble.com/v1`. */
  apiBase: string;
  /** Toolsets to register at start-up (see toolsets.ts). */
  toolsets: string[];
}

export const DEFAULT_API_BASE = 'https://api.steyble.com/v1';

/** Hosts the key may be sent to without STEYBLE_ALLOW_CUSTOM_API_BASE=1. */
export const ALLOWED_API_HOSTS: readonly string[] = ['api.steyble.com'];

const LOOPBACK = new Set(['127.0.0.1', '::1', '[::1]', 'localhost']);

export interface ApiBaseDecision {
  apiBase: string;
  /** One line for stderr at start-up: the override was ignored, or the key goes to a custom host. */
  warning?: string;
}

/**
 * `STEYBLE_API_BASE` is the versioned API root, the URL that `/{service}/{action}` is appended to. The key travels
 * with every call, so only `https://api.steyble.com` is accepted by default. Any other base needs
 * `STEYBLE_ALLOW_CUSTOM_API_BASE=1`, and even then plain http only to a loopback host. A refused override falls back
 * to the default with a warning.
 */
export function resolveApiBase(raw: string | undefined, allowCustom: boolean): ApiBaseDecision {
  const trimmed = (raw ?? '').trim().replace(/\/+$/, '');
  if (!trimmed) return { apiBase: DEFAULT_API_BASE };
  const ignored = (why: string): ApiBaseDecision => ({
    apiBase: DEFAULT_API_BASE,
    warning: `STEYBLE_API_BASE ignored (${why}); using ${DEFAULT_API_BASE}.`,
  });

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return ignored('not a URL');
  }
  const host = url.hostname.toLowerCase();
  if (url.protocol === 'https:' && ALLOWED_API_HOSTS.includes(host)) return { apiBase: trimmed };
  if (!allowCustom) {
    return ignored(`${url.host} is not ${ALLOWED_API_HOSTS.join(', ')}; set STEYBLE_ALLOW_CUSTOM_API_BASE=1 to allow it`);
  }
  if (url.protocol === 'https:' || (url.protocol === 'http:' && LOOPBACK.has(host))) {
    return {
      apiBase: trimmed,
      warning: `STEYBLE_ALLOW_CUSTOM_API_BASE=1: the API key will be sent to ${url.protocol}//${url.host}.`,
    };
  }
  return ignored(`the key is never sent over ${url.protocol.replace(':', '')} to ${url.host}; only https, or http to loopback`);
}

/** Only the value `1` turns the custom-base escape hatch on. */
export function allowCustomApiBase(raw: string | undefined): boolean {
  return (raw ?? '').trim() === '1';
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

export function loadPlatformConfig(): SteybleConfig & { apiBaseWarning?: string } {
  const base = resolveApiBase(process.env.STEYBLE_API_BASE, allowCustomApiBase(process.env.STEYBLE_ALLOW_CUSTOM_API_BASE));
  return {
    apiKey: normalizeApiKey(process.env.STEYBLE_API_KEY),
    apiBase: base.apiBase,
    toolsets: parseToolsets(process.env.STEYBLE_MCP_TOOLSETS),
    ...(base.warning ? { apiBaseWarning: base.warning } : {}),
  };
}
