import { z } from 'zod';
import { API_BASE_URL, AUTH } from '../../shared/platformCatalog.js';
import { SteybleClient } from './client.js';
import { EXAMPLE_ARGS } from './examples.js';
import { buildPlatformTools, NOT_EXPOSED, type PlatformTool } from './tools.js';

export interface WireRequest {
  tool: string;
  method: 'GET' | 'POST';
  url: string;
  /** False for the keyless routes (`/health`, `/services`, `/docs`). */
  needsKey: boolean;
  body?: unknown;
}

interface Captured {
  method: string;
  url: string;
  body?: unknown;
  headers: Record<string, string>;
}
const box: { last: Captured | null } = { last: null };

const recorder = new SteybleClient(
  { apiBase: API_BASE_URL, apiKey: `${AUTH.sandboxPrefix}example` },
  {
    fetchImpl: async (url, init) => {
      box.last = {
        method: init?.method ?? 'GET',
        url,
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
        headers: { ...(init?.headers as Record<string, string>) },
      };
      return new Response('{}', { status: 200 });
    },
  },
);

let cache: PlatformTool[] | null = null;
function tools(): PlatformTool[] {
  return (cache ??= buildPlatformTools(recorder));
}

/** The Platform tool that serves `service/action`, if one does. */
export function toolFor(service: string, action: string): PlatformTool | undefined {
  const key = `${service}/${action}`;
  return tools().find((t) => t.endpoints.includes(key));
}

/** Every exposed action and every action left out (with its reason), per service, as the Platform tools see them. */
export function actionsOf(service: string): { exposed: Array<{ action: string; tool: string }>; notExposed: Record<string, string> } {
  const exposed: Array<{ action: string; tool: string }> = [];
  for (const t of tools()) {
    for (const e of t.endpoints) {
      const [s, ...rest] = e.split('/');
      if (s === service) exposed.push({ action: rest.join('/'), tool: t.tool.name });
    }
  }
  const notExposed = Object.fromEntries(
    Object.entries(NOT_EXPOSED)
      .filter(([k]) => k.split('/')[0] === service)
      .map(([k, v]) => [k.slice(service.length + 1), v]),
  );
  return { exposed, notExposed };
}

/**
 * The request a Platform tool sends for `args` (its example when omitted), captured without touching the network.
 * Throws when the arguments fail the tool's own input schema.
 */
export async function wireRequest(toolName: string, args?: Record<string, unknown>): Promise<WireRequest> {
  const t = tools().find((x) => x.tool.name === toolName);
  if (!t) throw new Error(`Unknown Platform tool ${toolName}`);
  const parsed = z.object(t.tool.inputSchema).parse(args ?? EXAMPLE_ARGS[toolName] ?? {});
  box.last = null;
  await t.tool.handler(parsed, { identity: 'example', environment: 'production' });
  const req = box.last as Captured | null;
  if (!req) throw new Error(`${toolName} made no request`);
  return {
    tool: toolName,
    method: req.method as 'GET' | 'POST',
    url: req.url,
    needsKey: 'x-api-key' in req.headers,
    ...(req.method === 'POST' ? { body: req.body } : {}),
  };
}
