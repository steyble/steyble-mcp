/**
 * Decisions for the Streamable HTTP transport, kept free of I/O so they can be tested directly.
 *
 * - The server binds to loopback unless STEYBLE_MCP_HTTP_HOST says otherwise, and refuses to start on any other
 *   address without STEYBLE_MCP_HTTP_TOKEN (fail closed: an off-loopback /mcp is never unauthenticated).
 * - The bearer token is compared in constant time.
 * - The Host (DNS-rebind) and Origin checks stay as defence in depth. Both headers are client-controlled, so neither
 *   replaces the token.
 */

import { createHash, timingSafeEqual } from 'node:crypto';

export const DEFAULT_HTTP_HOST = '127.0.0.1';

const LOOPBACK_HOSTS = new Set(['127.0.0.1', '::1', 'localhost']);

/** Strips IPv6 brackets and lower-cases, so `[::1]` and `LOCALHOST` compare as loopback. */
function bareHost(host: string): string {
  return host.trim().toLowerCase().replace(/^\[(.*)\]$/, '$1');
}

export function isLoopbackHost(host: string): boolean {
  return LOOPBACK_HOSTS.has(bareHost(host));
}

export type StartupDecision = { ok: true } | { ok: false; error: string };

/** Whether the HTTP transport may start on `bindHost` with the configured token. */
export function checkHttpStartup(bindHost: string, token: string): StartupDecision {
  if (isLoopbackHost(bindHost) || token) return { ok: true };
  return {
    ok: false,
    error:
      `Refusing to start: STEYBLE_MCP_HTTP_HOST=${bindHost} is not a loopback address and STEYBLE_MCP_HTTP_TOKEN is ` +
      'not set, so /mcp would be open to the network. Set STEYBLE_MCP_HTTP_TOKEN, or bind to 127.0.0.1.',
  };
}

/** Constant-time check of an `Authorization: Bearer <token>` header. Both sides are hashed to equal-length buffers. */
export function bearerMatches(authorization: string | undefined, expected: string): boolean {
  if (!expected) return false;
  const header = authorization ?? '';
  const given = header.startsWith('Bearer ') ? header.slice(7) : '';
  const a = createHash('sha256').update(given).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b) && given.length > 0;
}

/** The host part of a Host header: `example.com:3100` → `example.com`, `[::1]:3100` → `::1`. */
export function hostFromHeader(hostHeader: string | undefined): string {
  const h = (hostHeader ?? '').trim();
  if (h.startsWith('[')) return bareHost(h.slice(0, h.indexOf(']') + 1));
  return bareHost(h.split(':')[0]);
}

export interface McpRequestPolicy {
  /** Origins allowed on /mcp. Empty: only loopback (or the bind host) Host headers are accepted. */
  allowedOrigins: string[];
  /** Bearer token required on /mcp; empty means none (only possible on loopback, see checkHttpStartup). */
  token: string;
  /** The address the server is bound to; a request naming it in Host is not a rebinding attempt. */
  bindHost: string;
}

export interface McpRequestHeaders {
  host?: string;
  origin?: string;
  authorization?: string;
}

export type McpRequestDecision =
  | { status: 200; allowOrigin?: string }
  | { status: 401 | 403; reason: string };

/** Host and Origin checks first (defence in depth), then the token. */
export function authorizeMcpRequest(headers: McpRequestHeaders, policy: McpRequestPolicy): McpRequestDecision {
  if (policy.allowedOrigins.length === 0) {
    const host = hostFromHeader(headers.host);
    const wildcard = ['0.0.0.0', '::'].includes(bareHost(policy.bindHost));
    if (host && !isLoopbackHost(host) && (wildcard || host !== bareHost(policy.bindHost))) {
      return { status: 403, reason: 'Forbidden host' };
    }
  }

  let allowOrigin: string | undefined;
  if (headers.origin) {
    if (policy.allowedOrigins.includes(headers.origin)) allowOrigin = headers.origin;
    else if (policy.allowedOrigins.length > 0) return { status: 403, reason: 'Origin not allowed' };
  }

  if (policy.token && !bearerMatches(headers.authorization, policy.token)) {
    return { status: 401, reason: 'Unauthorized' };
  }
  return allowOrigin ? { status: 200, allowOrigin } : { status: 200 };
}

/** `host:port` for a log line, with IPv6 in brackets. */
export function formatAddress(address: string, port: number): string {
  return address.includes(':') ? `[${address}]:${port}` : `${address}:${port}`;
}
