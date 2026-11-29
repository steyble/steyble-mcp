import { z } from 'zod';
import { defineTool } from '../../shared/defineTool.js';
import { safeRead } from '../../shared/files.js';
import type { McpConfig } from '../../shared/config.js';
import { EDUCATION, POLICY_ENGINE, PUBLIC_FAQ } from './data.js';
import {
  API_BASE_URL,
  API_DOCS_URL,
  AUTH,
  COMMERCIAL_MODEL,
  DEVELOPER_DOCS_URL,
  LIVE_SERVICES,
  SERVICES,
  WEBHOOK_ENVELOPE_FIELDS,
  WEBHOOK_EVENTS,
  WEBHOOK_SIGNATURE,
} from '../../shared/platformCatalog.js';

function text(s: string) {
  return { content: [{ type: 'text' as const, text: s }] };
}

const PUBLIC_RO = {
  audience: 'public' as const,
  mutation: 'read-only' as const,
  environment: 'prod-safe' as const,
  requiresApproval: false,
  sensitivity: 'low' as const,
  auditRequired: false,
  rateLimitNeeded: true,
};

export function buildPublicTools(config: McpConfig) {
  const root = config.docsRoot;

  const searchDocs = defineTool({
    name: 'search_public_docs',
    title: 'Search Public Docs',
    description: 'Search the curated public FAQ and education knowledge base. Returns only public, non-sensitive content.',
    classification: PUBLIC_RO,
    inputSchema: { query: z.string().min(1).max(160) },
    handler: (input) => {
      const words = input.query.toLowerCase().split(/\W+/).filter((w) => w.length > 2);
      const score = (text: string) => words.filter((w) => text.toLowerCase().includes(w)).length;
      const faq = PUBLIC_FAQ.map((f) => ({ f, n: score(`${f.q} ${f.a} ${f.tags.join(' ')}`) }))
        .filter((x) => x.n > 0)
        .sort((a, b) => b.n - a.n)
        .slice(0, 5)
        .map((x) => x.f);
      const topics = Object.keys(EDUCATION).filter((k) => score(`${k} ${EDUCATION[k]}`) > 0);
      return text(JSON.stringify({ faq, educationTopics: topics }, null, 2));
    },
  });

  const apiDocs = defineTool({
    name: 'get_public_api_docs',
    title: 'Get Public API Docs',
    description: 'Public facts about the Steyble Global API: base URL, auth, the live services, what it costs, and where the docs are.',
    classification: PUBLIC_RO,
    inputSchema: {},
    handler: () =>
      text(
        JSON.stringify(
          {
            baseUrl: API_BASE_URL,
            request: `{GET|POST} ${API_BASE_URL}/{service}/{action}`,
            auth: `${AUTH.header} header. ${AUTH.howToGet}`,
            keyless: AUTH.keyless,
            services: LIVE_SERVICES.map((s) => ({ service: s.id, title: s.title, summary: s.summary, selfServe: s.selfServe === true })),
            notOffered: SERVICES.filter((s) => s.status !== 'live').map((s) => s.id),
            commercialModel: COMMERCIAL_MODEL,
            docs: { reference: API_DOCS_URL, guide: DEVELOPER_DOCS_URL },
            note: 'For examples and request validation use the Steyble Developer MCP; to call the API from an agent use @steyble/mcp-server.',
          },
          null,
          2,
        ),
      ),
  });

  const walletExample = defineTool({
    name: 'generate_wallet_integration_example',
    title: 'Generate Wallet Integration Example',
    description: 'Generate a generic, public wallet-connection example (viem/wagmi).',
    classification: PUBLIC_RO,
    inputSchema: { framework: z.enum(['viem', 'wagmi']).optional() },
    handler: (input) => {
      const fw = input.framework ?? 'viem';
      const snippet =
        fw === 'wagmi'
          ? `import { createConfig, http } from 'wagmi';\nimport { mainnet, arbitrum } from 'wagmi/chains';\n\nexport const config = createConfig({\n  chains: [mainnet, arbitrum],\n  transports: { [mainnet.id]: http(), [arbitrum.id]: http() },\n});`
          : `import { createWalletClient, custom } from 'viem';\nimport { mainnet } from 'viem/chains';\n\nconst client = createWalletClient({\n  chain: mainnet,\n  transport: custom(window.ethereum),\n});\nconst [address] = await client.requestAddresses();`;
      return text(JSON.stringify({ framework: fw, snippet }, null, 2));
    },
  });

  const explainMpc = defineTool({
    name: 'explain_mpc_concept',
    title: 'Explain MPC Concept',
    description: 'Explain an MPC / custody concept in plain language (public education).',
    classification: PUBLIC_RO,
    inputSchema: {
      concept: z.enum(['mpc', 'threshold-signing', 'key-refresh', 'account-abstraction', 'custody', 'unsigned-transactions']).optional(),
    },
    handler: (input) => {
      const c = input.concept ?? 'mpc';
      return text(JSON.stringify({ concept: c, explanation: EDUCATION[c], topics: Object.keys(EDUCATION) }, null, 2));
    },
  });

  const explainPolicy = defineTool({
    name: 'explain_policy_engine',
    title: 'Explain Policy Engine',
    description: 'Explain how a transaction policy engine works (public education).',
    classification: PUBLIC_RO,
    inputSchema: {},
    handler: () => text(JSON.stringify({ explanation: POLICY_ENGINE }, null, 2)),
  });

  const testnetExample = defineTool({
    name: 'generate_testnet_example',
    title: 'Generate Testnet Example',
    description: 'Generate a public testnet example (e.g. Sepolia) for safe experimentation.',
    classification: PUBLIC_RO,
    inputSchema: { chain: z.enum(['sepolia', 'arbitrum-sepolia', 'base-sepolia']).optional() },
    handler: (input) => {
      const chain = input.chain ?? 'sepolia';
      const ids: Record<string, number> = { sepolia: 11155111, 'arbitrum-sepolia': 421614, 'base-sepolia': 84532 };
      const viemName = ({ sepolia: 'sepolia', 'arbitrum-sepolia': 'arbitrumSepolia', 'base-sepolia': 'baseSepolia' } as const)[chain];
      const snippet = `import { createPublicClient, http } from 'viem';\nimport { ${viemName} } from 'viem/chains';\n\nconst client = createPublicClient({ chain: ${viemName}, transport: http() });\nconst block = await client.getBlockNumber();\nconsole.log('Latest ${chain} block:', block);`;
      return text(JSON.stringify({ chain, chainId: ids[chain], snippet, faucetHint: 'Use a public faucet to fund a testnet address.' }, null, 2));
    },
  });

  const validateWebhook = defineTool({
    name: 'validate_webhook_payload',
    title: 'Validate Webhook Payload',
    description:
      'Check a received Steyble webhook body has the signed envelope (event_type, tenant_id, data, timestamp) and a known event type, and that the signature header is well formed. It cannot check the signature itself: that needs your secret.',
    classification: PUBLIC_RO,
    inputSchema: {
      payload: z.record(z.unknown()),
      signatureHeader: z.string().max(200).optional().describe(`The ${WEBHOOK_SIGNATURE.header} header value.`),
    },
    handler: (input) => {
      const issues: string[] = [];
      const missing = WEBHOOK_ENVELOPE_FIELDS.filter((f) => !(f in input.payload));
      if (missing.length) issues.push(`Missing envelope fields: ${missing.join(', ')}`);
      const type = input.payload.event_type;
      if (typeof type === 'string' && !(WEBHOOK_EVENTS as readonly string[]).includes(type)) issues.push(`Unknown event_type "${type}".`);
      const ts = input.payload.timestamp;
      if (ts !== undefined && (typeof ts !== 'string' || Number.isNaN(Date.parse(ts)))) issues.push('timestamp is not an ISO 8601 time.');
      if ('event' in input.payload && !('event_type' in input.payload)) issues.push('The event type is in event_type, not event.');
      if (input.signatureHeader !== undefined && !/^sha256=[0-9a-f]{64}$/.test(input.signatureHeader)) {
        issues.push(`${WEBHOOK_SIGNATURE.header} should look like sha256=<64 hex characters>.`);
      }
      return text(
        JSON.stringify(
          {
            ok: issues.length === 0,
            expected: WEBHOOK_ENVELOPE_FIELDS,
            issues,
            signature: `${WEBHOOK_SIGNATURE.header}: ${WEBHOOK_SIGNATURE.format}`,
            note: 'Verify the HMAC over the raw body with your webhook secret before trusting the payload; the Developer MCP explain_webhook_event has the code.',
          },
          null,
          2,
        ),
      );
    },
  });

  const changelog = defineTool({
    name: 'get_changelog',
    title: 'Get Changelog',
    description: 'Return the public changelog if bundled, otherwise a stub.',
    classification: PUBLIC_RO,
    inputSchema: {},
    handler: () => {
      const cl = safeRead(root, 'CHANGELOG.md') ?? safeRead(root, 'mcp/CHANGELOG.md');
      return text(JSON.stringify({ changelog: cl ? cl.slice(0, 6000) : 'No public changelog bundled in this build.' }, null, 2));
    },
  });

  const status = defineTool({
    name: 'get_status_page_summary',
    title: 'Get Status Page Summary',
    description:
      'Return a public status summary. If STEYBLE_STATUS_URL is configured it fetches that JSON endpoint; otherwise returns a static pointer to the public status page.',
    classification: PUBLIC_RO,
    inputSchema: {},
    handler: async () => {
      const url = process.env.STEYBLE_STATUS_URL;
      if (url) {
        try {
          const ctrl = new AbortController();
          const timer = setTimeout(() => ctrl.abort(), 4000);
          const res = await fetch(url, { signal: ctrl.signal });
          clearTimeout(timer);
          const data = await res.json();
          return text(JSON.stringify({ source: url, status: res.status, data }, null, 2));
        } catch (e) {
          return text(
            JSON.stringify({ source: url, error: 'Failed to fetch status', statusPage: 'https://status.steyble.com' }, null, 2),
          );
        }
      }
      return text(
        JSON.stringify(
          {
            status: 'unknown',
            note: 'No STEYBLE_STATUS_URL configured. Visit the public status page for live status.',
            statusPage: 'https://status.steyble.com',
          },
          null,
          2,
        ),
      );
    },
  });

  return [searchDocs, apiDocs, walletExample, explainMpc, explainPolicy, testnetExample, validateWebhook, changelog, status];
}
