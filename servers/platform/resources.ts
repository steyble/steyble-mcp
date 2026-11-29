import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  API_BASE_URL,
  API_DOCS_URL,
  AUTH,
  COMMERCIAL_MODEL,
  CONTACT_URL,
  DASHBOARD_URL,
  PACKAGE_LIMIT_CODES,
  DEVELOPER_DOCS_URL,
  RATE_LIMITS,
  RESPONSE_FORMAT,
  SELF_SERVE_SERVICES,
  SERVICES,
  SIGNUP_URL,
  SUPPORT_EMAIL,
  WEBHOOK_EVENTS,
  WEBHOOK_SIGNATURE,
} from '../../shared/platformCatalog.js';

export const SERVICES_DIRECTORY = {
  baseUrl: `${API_BASE_URL}/{service}/{action}`,
  documentation: API_DOCS_URL,
  authentication: { header: AUTH.header, howToGet: AUTH.howToGet, keyless: AUTH.keyless },
  rateLimits: RATE_LIMITS,
  packageLimits: { codes: PACKAGE_LIMIT_CODES, upgrade: DASHBOARD_URL },
  selfServeServices: SELF_SERVE_SERVICES,
  responseFormat: RESPONSE_FORMAT,
  commercialModel: COMMERCIAL_MODEL,
  services: SERVICES.filter((s) => s.status === 'live'),
  notOffered: SERVICES.filter((s) => s.status !== 'live'),
  webhooks: { events: WEBHOOK_EVENTS, signature: WEBHOOK_SIGNATURE },
};

export const QUICKSTART = `# Steyble Global API — quickstart

One API key for swaps, bridges, prediction markets, perps, staking and yield, fiat on/off-ramps, and wallet data.
Self-custodial: Steyble returns quotes and unsigned transactions; your user's wallet signs.

## 1. Get a key
${AUTH.howToGet}
Self-serve keys cover ${SELF_SERVE_SERVICES.join(', ')}; other services are enabled on request (${CONTACT_URL}).
Keyless: \`GET ${API_BASE_URL}/health\`, \`GET ${API_BASE_URL}/services\`, \`GET ${API_DOCS_URL}\`.

## 2. Call a service
\`\`\`bash
# Quote 1 ETH -> USDC on Base (amount in wei; tokens are addresses, native ETH = 0xEeee…EEeE)
curl -X POST ${API_BASE_URL}/swap/quote \\
  -H "x-api-key: $STEYBLE_API_KEY" -H "content-type: application/json" \\
  -d '{"chainId":8453,"fromToken":"0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE","toToken":"0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913","amount":"1000000000000000000"}'

# Open Polymarket markets
curl "${API_BASE_URL}/predict/partner-markets?limit=5" -H "x-api-key: $STEYBLE_API_KEY"

# Hyperliquid perp fee for a $1,000 BTC order (size is USD)
curl -X POST ${API_BASE_URL}/perps/quote -H "x-api-key: $STEYBLE_API_KEY" -H "content-type: application/json" \\
  -d '{"symbol":"BTC","size":"1000"}'
\`\`\`

Answers carry \`_platform\` (requestId, fee breakdown). ${RESPONSE_FORMAT.error}

## 3. Units
- swap, bridge, Lido stake: integer strings in the token's smallest unit (wei).
- exchange (Changelly), off-ramp, Yield.xyz actions: human amounts ("0.5").
- perps and Hyperliquid spot \`size\`: USD notional.
- collectibles: prices in USDC (human amounts); wallets and cards are base58 Solana addresses.

## 4. Rate limits
${Object.entries(RATE_LIMITS).map(([tier, v]) => `- ${tier}: ${v}`).join('\n')}
Live self-serve keys also count against their package (\`429\` with \`code\` and \`upgrade\`): ${Object.entries(PACKAGE_LIMIT_CODES).map(([c, w]) => `\`${c}\` (${w})`).join(', ')}. Usage: ${DASHBOARD_URL}.

## 5. Fees
${COMMERCIAL_MODEL}

## 6. Webhooks
Signed with \`${WEBHOOK_SIGNATURE.header}: ${WEBHOOK_SIGNATURE.format}\`. Events include swap.completed, bridge.completed,
onramp.purchase.completed, payment.confirmed and ${WEBHOOK_EVENTS.length - 4} more (see steyble://services).

## More
- Developer docs: ${DEVELOPER_DOCS_URL}
- Sign up: ${SIGNUP_URL}
- Dashboard: ${DASHBOARD_URL}
- Support: ${SUPPORT_EMAIL}
`;

export function registerPlatformResources(server: McpServer) {
  server.registerResource(
    'services-directory',
    'steyble://services',
    {
      title: 'Steyble services directory',
      description: 'Every Steyble Global API service with status and providers, authentication, rate limits, response format, fees and webhook events',
      mimeType: 'application/json',
    },
    async (uri) => ({ contents: [{ uri: uri.href, text: JSON.stringify(SERVICES_DIRECTORY, null, 2) }] }),
  );

  server.registerResource(
    'platform-api-docs',
    'steyble://docs/platform-api',
    {
      title: 'Steyble API quickstart',
      description: 'Get a key, make a first call with curl, units, rate limits, fees and webhooks',
      mimeType: 'text/markdown',
    },
    async (uri) => ({ contents: [{ uri: uri.href, text: QUICKSTART }] }),
  );
}
