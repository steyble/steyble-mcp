import type { SteybleConfig } from './config.js';

export interface PlatformResponse {
  status: number;
  data: unknown;
  requestId?: string;
  retryAfter?: string;
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface ClientOptions {
  fetchImpl?: FetchLike;
  timeoutMs?: number;
  userAgent?: string;
}

const DEFAULT_TIMEOUT_MS = 30_000;

/**
 * HTTP client for the Steyble Global API (`{apiBase}/{service}/{action}`, `x-api-key` auth).
 * Path- and query-routed services read GET query strings; body-routed services read the POST body.
 */
export class SteybleClient {
  readonly apiBase: string;
  private readonly apiKey: string;
  private readonly fetchImpl: FetchLike;
  private readonly timeoutMs: number;
  private readonly userAgent: string;

  constructor(config: Pick<SteybleConfig, 'apiKey' | 'apiBase'>, options: ClientOptions = {}) {
    this.apiBase = config.apiBase.replace(/\/+$/, '');
    this.apiKey = config.apiKey;
    this.fetchImpl = options.fetchImpl ?? ((input, init) => fetch(input, init));
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.userAgent = options.userAgent ?? 'steyble-mcp';
  }

  hasKey(): boolean {
    return this.apiKey.length > 0;
  }

  /** POST a JSON body to a service action. */
  call(service: string, action: string, body: Record<string, unknown> = {}): Promise<PlatformResponse> {
    return this.request('POST', `/${service}/${action}`, { body: compact(body) });
  }

  /** GET a service action with query parameters. */
  get(service: string, action: string, query: Record<string, unknown> = {}): Promise<PlatformResponse> {
    return this.request('GET', `/${service}/${action}`, { query });
  }

  /** GET a key-less meta route (`/health`, `/services`, `/docs`). */
  meta(path: 'health' | 'services' | 'docs'): Promise<PlatformResponse> {
    return this.request('GET', `/${path}`, { keyless: true });
  }

  /** GET a keyed tenant route (`/fee-schedule`, `/branding`). */
  tenant(path: 'fee-schedule' | 'branding'): Promise<PlatformResponse> {
    return this.request('GET', `/${path}`, {});
  }

  private async request(
    method: 'GET' | 'POST',
    path: string,
    opts: { query?: Record<string, unknown>; body?: Record<string, unknown>; keyless?: boolean },
  ): Promise<PlatformResponse> {
    const qs = toQueryString(opts.query ?? {});
    const url = `${this.apiBase}${path}${qs ? `?${qs}` : ''}`;
    const headers: Record<string, string> = {
      accept: 'application/json',
      'user-agent': this.userAgent,
      'x-client-type': 'sdk',
    };
    if (!opts.keyless && this.apiKey) headers['x-api-key'] = this.apiKey;
    if (method === 'POST') headers['content-type'] = 'application/json';

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.timeoutMs);
    let res: Response;
    try {
      res = await this.fetchImpl(url, {
        method,
        headers,
        body: method === 'POST' ? JSON.stringify(opts.body ?? {}) : undefined,
        signal: ctrl.signal,
      });
    } catch (err) {
      const timedOut = (err as { name?: string })?.name === 'AbortError';
      return {
        status: 0,
        data: {
          error: timedOut ? `No answer within ${this.timeoutMs / 1000}s` : 'The Steyble API could not be reached',
          code: timedOut ? 'CLIENT_TIMEOUT' : 'NETWORK_ERROR',
        },
      };
    } finally {
      clearTimeout(timer);
    }

    const raw = await res.text();
    let data: unknown;
    try {
      data = raw.length ? JSON.parse(raw) : {};
    } catch {
      data = { error: 'The API answered with a non-JSON body', code: 'INVALID_RESPONSE', excerpt: raw.slice(0, 200) };
    }
    return {
      status: res.status,
      data,
      requestId: res.headers.get('x-request-id') ?? undefined,
      retryAfter: res.headers.get('retry-after') ?? undefined,
    };
  }
}

/** Drop undefined values so optional tool inputs are not sent as `null`. */
export function compact(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) if (v !== undefined) out[k] = v;
  return out;
}

export function toQueryString(query: Record<string, unknown>): string {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) {
    if (v === undefined || v === null || v === '') continue;
    params.set(k, Array.isArray(v) ? v.join(',') : String(v));
  }
  return params.toString();
}
