import { McpServer, type RegisteredTool } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { loadConfig, type McpConfig } from '../../shared/config.js';
import { AuditLogger } from '../../shared/audit.js';
import { defineTool, registerDefinedTool, type AnyDefinedTool } from '../../shared/defineTool.js';
import type { ToolClassification } from '../../shared/classification.js';
import {
  API_BASE_URL,
  API_DOCS_URL,
  AUTH,
  COMMERCIAL_MODEL,
  CONTACT_URL,
  DASHBOARD_URL,
  PACKAGE_LIMIT_CODES,
  PRICING_URL,
  RATE_LIMITS,
  RESPONSE_FORMAT,
  SERVICES,
  SIGNUP_URL,
} from '../../shared/platformCatalog.js';
import { loadPlatformConfig } from './config.js';
import { SteybleClient, type FetchLike } from './client.js';
import { buildPlatformTools, NOT_EXPOSED, TOOLSETS, TOOLSET_NAMES, type PlatformTool, type Toolset } from './tools.js';
import { ALL, selectTools } from './toolsets.js';
import { registerPlatformResources } from './resources.js';
import { registerPlatformPrompts } from './prompts.js';

export const SERVER_NAME = '@steyble/mcp-server';
export const SERVER_VERSION = '2.0.0';

/** API-base warnings already printed, so a process that builds several servers says each once. */
const warnedApiBase = new Set<string>();

export const INSTRUCTIONS = `Steyble is one API for crypto products: swaps, bridges, Polymarket prediction markets, Hyperliquid perps, staking and yield, buying and selling crypto for fiat, wallet balances and portfolios (${API_BASE_URL}, header x-api-key).
- Start with steyble_api_catalog to see every service, which tools are on, and how to switch more on with steyble_enable_toolsets.
- Amounts: swap, bridge and Lido take integers in the token's smallest unit (wei); exchange, off-ramp and Yield.xyz take human amounts; perps size is USD. Each tool says which.
- Tokens are contract addresses: resolve a symbol with steyble_swap_tokens or steyble_bridge_tokens first.
- Every tool here reads, quotes or builds UNSIGNED transactions. Nothing is signed, sent or charged; the user signs with their own wallet.
- Quotes show the platform fee: tell the user what they pay.
- Without STEYBLE_API_KEY only steyble_api_status and steyble_api_catalog work. ${AUTH.howToGet}`;

const LOCAL: ToolClassification = {
  audience: 'client',
  mutation: 'read-only',
  environment: 'prod-safe',
  requiresApproval: false,
  sensitivity: 'low',
  auditRequired: false,
  rateLimitNeeded: false,
};

export interface CreateServerOptions {
  fetchImpl?: FetchLike;
  apiKey?: string;
  toolsets?: string[];
}

export function createServer(
  repoRoot: string,
  opts: CreateServerOptions = {},
): { server: McpServer; config: McpConfig; tools: PlatformTool[] } {
  const config = loadConfig(repoRoot);
  // Keyed Platform tools are 'client' audience; default identity to platform-client.
  const identity = process.env.STEYBLE_MCP_IDENTITY || 'platform-client';
  const audit = new AuditLogger(SERVER_NAME, config.auditSink);

  const platformConfig = loadPlatformConfig();
  if (platformConfig.apiBaseWarning && !warnedApiBase.has(platformConfig.apiBaseWarning)) {
    warnedApiBase.add(platformConfig.apiBaseWarning);
    process.stderr.write(`[${SERVER_NAME}] ${platformConfig.apiBaseWarning}\n`);
  }
  const apiKey = opts.apiKey ?? platformConfig.apiKey;
  if (!apiKey && !opts.fetchImpl) {
    process.stderr.write(`[${SERVER_NAME}] STEYBLE_API_KEY is not set: only steyble_api_status and steyble_api_catalog work. ${AUTH.howToGet}\n`);
  }
  const client = new SteybleClient(
    { apiBase: platformConfig.apiBase, apiKey },
    { fetchImpl: opts.fetchImpl, userAgent: `steyble-mcp/${SERVER_VERSION}` },
  );

  const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION }, { instructions: INSTRUCTIONS });
  const deps = { env: config.env, identity, audit };

  const tools = buildPlatformTools(client);
  const selection = selectTools(tools, opts.toolsets ?? platformConfig.toolsets);
  for (const name of selection.unknown) {
    process.stderr.write(`[${SERVER_NAME}] Unknown toolset "${name}" in STEYBLE_MCP_TOOLSETS. Known: core, all, ${TOOLSET_NAMES.join(', ')}\n`);
  }

  const registered = new Map<string, RegisteredTool>();
  for (const t of tools) {
    const handle = registerDefinedTool(server, t.tool, deps);
    if (!selection.active.has(t.tool.name)) handle.disable();
    registered.set(t.tool.name, handle);
  }

  for (const tool of buildMetaTools(tools, registered, client)) registerDefinedTool(server, tool, deps);
  registerPlatformResources(server);
  registerPlatformPrompts(server);

  return { server, config: { ...config, identity }, tools };
}

function buildMetaTools(
  tools: PlatformTool[],
  registered: Map<string, RegisteredTool>,
  client: SteybleClient,
): AnyDefinedTool[] {
  const toolsetView = () =>
    Object.fromEntries(
      TOOLSET_NAMES.map((name) => {
        const members = tools.filter((t) => t.toolset === name);
        const on = members.filter((t) => registered.get(t.tool.name)?.enabled).length;
        return [name, { description: TOOLSETS[name], tools: members.map((t) => t.tool.name), enabled: `${on}/${members.length}` }];
      }),
    );

  const catalog = defineTool({
    name: 'steyble_api_catalog',
    title: 'Steyble API catalogue',
    description:
      'Every Steyble service with its status and the MCP tools that cover it, the toolsets and which are on, how to authenticate, rate limits, fees and the response format. Needs no API key. Call this first.',
    classification: LOCAL,
    inputSchema: {},
    handler: () => {
      const byService = new Map<string, string[]>();
      for (const t of tools) {
        for (const ep of t.endpoints) {
          const service = ep.split('/')[0];
          byService.set(service, [...(byService.get(service) ?? []), t.tool.name]);
        }
      }
      const body = {
        api: {
          baseUrl: API_BASE_URL,
          docs: API_DOCS_URL,
          authentication: {
            header: AUTH.header,
            howToGet: AUTH.howToGet,
            signup: SIGNUP_URL,
            dashboard: DASHBOARD_URL,
            otherServices: `Services without selfServe are enabled on request: ${CONTACT_URL}`,
            keySet: client.hasKey(),
          },
          rateLimits: RATE_LIMITS,
          packageLimits: { codes: PACKAGE_LIMIT_CODES, upgrade: DASHBOARD_URL, packages: PRICING_URL },
          responseFormat: RESPONSE_FORMAT,
          commercialModel: COMMERCIAL_MODEL,
        },
        services: SERVICES.filter((s) => s.status === 'live').map((s) => ({
          id: s.id,
          title: s.title,
          summary: s.summary,
          ...(s.providers ? { providers: s.providers } : {}),
          selfServe: s.selfServe === true,
          endpoint: `${API_BASE_URL}/${s.id}/{action}`,
          mcpTools: [...new Set(byService.get(s.id) ?? [])],
        })),
        notOffered: SERVICES.filter((s) => s.status !== 'live').map((s) => ({ id: s.id, title: s.title, status: s.status, why: s.statusNote })),
        actionsNotExposed: NOT_EXPOSED,
        toolsets: toolsetView(),
        enableMore: 'Call steyble_enable_toolsets, or set STEYBLE_MCP_TOOLSETS (e.g. "core,tx" or "all") in the server config.',
      };
      return { content: [{ type: 'text', text: JSON.stringify(body) }] };
    },
  });

  const enable = defineTool({
    name: 'steyble_enable_toolsets',
    title: 'Switch on Steyble toolsets',
    description: `Switch on more Steyble tools for this session. Toolsets: ${TOOLSET_NAMES.filter((n) => n !== 'discovery').map((n) => `${n} (${TOOLSETS[n]})`).join('; ')}. "all" switches on everything.`,
    classification: LOCAL,
    inputSchema: {
      toolsets: z.array(z.enum([ALL, ...TOOLSET_NAMES] as [string, ...string[]])).min(1),
    },
    handler: (p) => {
      const wanted = p.toolsets.includes(ALL) ? TOOLSET_NAMES : (p.toolsets as Toolset[]);
      const enabled: string[] = [];
      for (const t of tools) {
        const handle = registered.get(t.tool.name);
        if (handle && wanted.includes(t.toolset) && !handle.enabled) {
          handle.enable();
          enabled.push(t.tool.name);
        }
      }
      const text = JSON.stringify({
        enabled,
        note: enabled.length ? 'These tools are now listed. If your client does not refresh its tool list, reconnect the server.' : 'Already on.',
      });
      return { content: [{ type: 'text', text }] };
    },
  });

  return [catalog, enable];
}
