import { z, type ZodRawShape } from 'zod';
import { defineTool, type AnyDefinedTool, type DefinedTool } from '../../shared/defineTool.js';
import type { ToolClassification } from '../../shared/classification.js';
import { AUTH, CONTACT_URL, DASHBOARD_URL, PACKAGE_LIMIT_CODES, SELF_SERVE_SERVICES, SUPPORT_EMAIL } from '../../shared/platformCatalog.js';
import type { SteybleClient, PlatformResponse } from './client.js';
import {
  shapeBridgeChains,
  shapeBridgeTokens,
  shapeList,
  shapePredictEvents,
  shapePrices,
  shapeSwapTokens,
  shapeYields,
} from './shape.js';

// ─── Toolsets ────────────────────────────────────────────────────────────────

export const TOOLSETS = {
  discovery: 'API status, the service catalogue, your fee schedule, and switching toolsets on. Always on.',
  swap: 'EVM token swaps (1inch): tokens and quotes.',
  bridge: 'Cross-chain transfers (LI.FI): chains, tokens, quotes, routes, status.',
  exchange: 'Crypto-to-crypto exchange (Changelly): currencies, pairs, quotes, address checks, order status.',
  predict: 'Polymarket prediction markets: markets, events, quotes, price history, parlay markets, a user\'s positions, parlays, orders and balances.',
  perps: 'Hyperliquid perpetuals: markets, HIP-3 markets, prices, fee quotes, an account\'s positions and orders.',
  earn: 'Staking and yield: Lido stats and quotes, Aave/Compound quotes, Yield.xyz discovery, details and positions.',
  ramps: 'Buy and sell crypto for fiat: on-ramp and off-ramp quotes across providers, fiat rates.',
  wallet: 'Balances for any EVM, Tron or Solana address; portfolio value, history and P&L.',
  hyperliquid: 'Hyperliquid spot, HYPE staking and vaults: markets, validators, vaults, an account\'s balances, fee quotes.',
  cardano: 'Cardano chain info, stake pools, an address\'s balance and delegation.',
  collectibles: 'Graded trading cards on Solana (Collector Crypt): marketplace, card detail and offers, mystery packs, a wallet\'s cards and offers, fees.',
  spend: 'Gift cards, mobile top-ups and eSIMs: catalogue, products, crypto price quotes.',
  payments: 'Crypto checkout: your merchant payment sessions and their status.',
  society: 'Steyble Society rewards: your users\' profiles, achievements and leaderboards.',
  partner: 'Your own integration: earnings, connected wallets, per-wallet volume and fees.',
  tx: 'Unsigned transaction builders (swap, approve, bridge step, stake, DeFi, Yield.xyz, Solana swap). The user signs with their own wallet; nothing is signed or sent here.',
} as const;

export type Toolset = keyof typeof TOOLSETS;
export const TOOLSET_NAMES = Object.keys(TOOLSETS) as Toolset[];

export interface PlatformTool {
  tool: AnyDefinedTool;
  toolset: Toolset;
  /** In the default selection (`core`), a small set that fits next to other servers. */
  core: boolean;
  /** `/v1` routes the tool calls, as `service/action`. */
  endpoints: string[];
  /** Answers without an API key. */
  keyless?: boolean;
}

// ─── Inputs ──────────────────────────────────────────────────────────────────

const evmAddress = z.string().regex(/^0x[0-9a-fA-F]{40}$/, 'a 0x-prefixed 40-hex EVM address');
const chainId = z.number().int().positive();
const baseUnits = z
  .string()
  .regex(/^[0-9]{1,78}$/, 'an integer string in the token\'s smallest unit')
  .describe('Amount in the token\'s smallest unit (wei for ETH: 1 ETH = "1000000000000000000"; 6 decimals for USDC: 1 USDC = "1000000")');
const NATIVE = '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE';
const tokenAddress = evmAddress.describe(`Token contract address; native ETH/MATIC/BNB is ${NATIVE}`);
const pathId = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/, 'an id of letters, digits, dot, dash, colon or underscore');
const limit = (dflt: number, max: number) =>
  z.number().int().min(1).max(max).optional().describe(`Max items to return (default ${dflt}, max ${max})`);
const symbols = z.array(z.string().min(1).max(32)).max(50).optional();
const solanaAddress = z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/, 'a base58 Solana address');
const PARLAY_CATEGORIES = [
  'all', 'soccer', 'basketball', 'american-football', 'hockey', 'tennis', 'esports', 'cricket', 'baseball', 'mma', 'politics', 'other',
] as const;
const COLLECTIBLE_SORTS = [
  'listedDateDesc', 'listedDateAsc', 'listedPriceAsc', 'listedPriceDesc', 'priceAsc', 'priceDesc',
  'nameAsc', 'nameDesc', 'yearAsc', 'yearDesc', 'dateAsc', 'dateDesc',
] as const;

// ─── Classification and results ──────────────────────────────────────────────

const PUBLIC_DATA: ToolClassification = {
  audience: 'client',
  mutation: 'read-only',
  environment: 'prod-safe',
  requiresApproval: false,
  sensitivity: 'low',
  auditRequired: false,
  rateLimitNeeded: true,
};

/** Takes a wallet address or returns an unsigned transaction: audited. */
const ACCOUNT_DATA: ToolClassification = { ...PUBLIC_DATA, sensitivity: 'medium', auditRequired: true };

const OUTPUT_BUDGET = 50_000;

export const HINTS: Record<number, string> = {
  0: 'The Steyble API could not be reached. Check the network, then retry.',
  400: 'The API refused the input. Check units (smallest-unit integers vs human amounts) and required fields; an unknown action lists available_actions.',
  401: `The API key is missing or invalid. Set STEYBLE_API_KEY. ${AUTH.howToGet}`,
  402: 'Insufficient balance for this operation.',
  403: `This key is not enabled for this service, or the call needs the end user's own proof. Self-serve keys cover ${SELF_SERVE_SERVICES.join(', ')}; ask for others at ${CONTACT_URL}.`,
  404: 'Not found: check the id.',
  410: 'This product is switched off or the action is retired.',
  429: 'Rate limited. Wait for Retry-After, then retry.',
  451: 'This service is not available in the caller\'s region.',
};

/** Hints by the gateway's `code`, which says more than the status (key entitlements and package limits). */
export const CODE_HINTS: Record<string, string> = {
  FORBIDDEN_SERVICE: `This key does not include this service. Self-serve keys cover ${SELF_SERVE_SERVICES.join(', ')} (steyble_api_catalog marks them); ask for others at ${CONTACT_URL}.`,
  KEY_MISCONFIGURED: `This key has no services enabled. Create a new key at ${DASHBOARD_URL}, or write to ${SUPPORT_EMAIL}.`,
  FEATURE_DISABLED: `This service is switched off for your account. Write to ${SUPPORT_EMAIL}.`,
  ...Object.fromEntries(
    Object.entries(PACKAGE_LIMIT_CODES).map(([code, what]) => [
      code,
      `Your package's limit on ${what} is reached. Retry after Retry-After (resetAt in the body), or upgrade at ${DASHBOARD_URL}.`,
    ]),
  ),
};

function toText(value: unknown) {
  let text = JSON.stringify(value);
  if (text.length > OUTPUT_BUDGET) {
    text = `${text.slice(0, OUTPUT_BUDGET)}…[cut at ${OUTPUT_BUDGET} characters: narrow the request with a filter or a lower limit]`;
  }
  return { content: [{ type: 'text' as const, text }] };
}

export function toResult(res: PlatformResponse, shape?: (data: unknown) => unknown) {
  if (res.status === 0 || res.status >= 400) {
    const body = typeof res.data === 'object' && res.data !== null ? (res.data as Record<string, unknown>) : { error: res.data };
    const code = typeof body.code === 'string' ? body.code : undefined;
    const hint =
      (code ? CODE_HINTS[code] : undefined) ?? HINTS[res.status] ?? (res.status >= 500 ? 'The upstream provider failed. Retry shortly.' : undefined);
    return {
      ...toText({
        status: res.status,
        ...body,
        ...(res.requestId ? { requestId: res.requestId } : {}),
        ...(res.retryAfter ? { retryAfter: res.retryAfter } : {}),
        ...(hint ? { hint } : {}),
      }),
      isError: true,
    };
  }
  return toText(shape ? shape(res.data) : res.data);
}

export const NO_KEY_MESSAGE =
  `No STEYBLE_API_KEY is set, so this tool cannot call the API. ${AUTH.howToGet} ` +
  'Set it as STEYBLE_API_KEY (the sandbox key is enough to try every tool). Until then, steyble_api_status and ' +
  'steyble_api_catalog work without a key.';

interface Spec<S extends ZodRawShape> extends Omit<DefinedTool<S>, 'classification' | 'openWorld' | 'marketData'> {
  toolset: Toolset;
  core?: boolean;
  endpoints: string[];
  keyless?: boolean;
  account?: boolean;
}

function platformTool<S extends ZodRawShape>(client: SteybleClient, spec: Spec<S>): PlatformTool {
  const { toolset, core = false, endpoints, keyless, account, handler, ...rest } = spec;
  const tool = defineTool<S>({
    ...rest,
    classification: account ? ACCOUNT_DATA : PUBLIC_DATA,
    openWorld: true,
    marketData: true,
    handler: (input, ctx) => {
      if (!keyless && !client.hasKey()) {
        return { content: [{ type: 'text', text: NO_KEY_MESSAGE }], isError: true };
      }
      return handler(input, ctx);
    },
  });
  return { tool, toolset, core, endpoints, keyless };
}

const UNSIGNED =
  'Returns UNSIGNED transaction data for the user to review and sign with their own wallet. Nothing is signed, sent or charged by this tool.';

// ─── Tools ───────────────────────────────────────────────────────────────────

export function buildPlatformTools(client: SteybleClient): PlatformTool[] {
  const t = <S extends ZodRawShape>(spec: Spec<S>) => platformTool(client, spec);

  return [
    // discovery
    t({
      toolset: 'discovery', core: true, keyless: true, endpoints: ['health'],
      name: 'steyble_api_status',
      title: 'Steyble API status',
      description: 'Check that the Steyble Global API (https://api.steyble.com/v1) is up and which API version is current. Needs no API key.',
      inputSchema: {},
      handler: async () => toResult(await client.meta('health')),
    }),
    t({
      toolset: 'discovery', core: true, endpoints: ['fee-schedule'],
      name: 'steyble_fee_schedule',
      title: 'Your fee schedule',
      description: 'The platform fee rates that apply to your API key, per service and action, and your share of each fee.',
      inputSchema: {},
      handler: async () => toResult(await client.tenant('fee-schedule')),
    }),

    // swap
    t({
      toolset: 'swap', core: true, endpoints: ['swap/tokens'],
      name: 'steyble_swap_tokens',
      title: 'Find swap tokens',
      description: 'Find tokens that can be swapped on an EVM chain, with contract address and decimals. Use it to turn a symbol like "USDC" into the address and decimals that steyble_swap_quote needs.',
      inputSchema: {
        chainId: chainId.optional().describe('EVM chain id (1 Ethereum, 10 Optimism, 56 BNB, 137 Polygon, 8453 Base, 42161 Arbitrum). Default 1'),
        search: z.string().min(1).max(64).optional().describe('Symbol, name or address to look for, e.g. "USDC"'),
        limit: limit(25, 200),
      },
      handler: async (p) =>
        toResult(await client.get('swap', 'tokens', { chainId: p.chainId ?? 1 }), (d) =>
          shapeSwapTokens(d, { search: p.search, limit: p.limit ?? 25 })),
    }),
    t({
      toolset: 'swap', core: true, endpoints: ['swap/quote'],
      name: 'steyble_swap_quote',
      title: 'Swap quote',
      description: 'Quote a same-chain EVM token swap: output amount, gas, and the platform fee (amount, percent, USD). Tokens are contract addresses (find them with steyble_swap_tokens); the amount is in the input token\'s smallest unit.',
      inputSchema: {
        chainId: chainId.describe('EVM chain id, e.g. 1 for Ethereum, 8453 for Base'),
        fromToken: tokenAddress,
        toToken: tokenAddress,
        amount: baseUnits,
        userWallet: evmAddress.optional().describe('The end user\'s wallet, for wallet-specific fee discounts'),
      },
      handler: async (p) => toResult(await client.call('swap', 'quote', p)),
    }),
    t({
      toolset: 'tx', endpoints: ['swap/spender'],
      name: 'steyble_swap_spender',
      title: 'Swap spender address',
      description: 'The router address an ERC-20 must approve before a swap on this chain. Compare it with the user\'s current allowance before building an approval.',
      inputSchema: { chainId: chainId.optional().describe('EVM chain id. Default 1') },
      handler: async (p) => toResult(await client.get('swap', 'spender', { chainId: p.chainId ?? 1 })),
    }),
    t({
      toolset: 'tx', account: true, endpoints: ['swap/approve'],
      name: 'steyble_swap_approve_tx',
      title: 'Build token approval',
      description: `Build an exact-amount ERC-20 approval for the swap router (never unlimited). ${UNSIGNED}`,
      inputSchema: { chainId, tokenAddress: evmAddress, amount: baseUnits },
      handler: async (p) => toResult(await client.call('swap', 'approve', p)),
    }),
    t({
      toolset: 'tx', account: true, endpoints: ['swap/build'],
      name: 'steyble_swap_build_tx',
      title: 'Build swap transaction',
      description: `Build a swap: the swap transaction and, when a platform fee applies, a separate fee transfer (feeTx). The user must sign both. ${UNSIGNED}`,
      inputSchema: {
        chainId,
        fromToken: tokenAddress,
        toToken: tokenAddress,
        amount: baseUnits,
        fromAddress: evmAddress.describe('The wallet that signs and pays'),
        slippage: z.number().min(0).max(50).describe('Max slippage in percent, e.g. 1 for 1%'),
        toAddress: evmAddress.optional().describe('Recipient if not fromAddress'),
        userWallet: evmAddress.optional(),
      },
      handler: async (p) => toResult(await client.call('swap', 'build', p)),
    }),

    // bridge
    t({
      toolset: 'bridge', core: true, endpoints: ['bridge/chains'],
      name: 'steyble_bridge_chains',
      title: 'Bridge chains',
      description: 'Chains supported for cross-chain transfers (EVM, Solana, Tron), with their ids for steyble_bridge_quote.',
      inputSchema: {},
      handler: async () => toResult(await client.get('bridge', 'chains'), shapeBridgeChains),
    }),
    t({
      toolset: 'bridge', core: true, endpoints: ['bridge/tokens'],
      name: 'steyble_bridge_tokens',
      title: 'Bridge tokens',
      description: 'Tokens that can be bridged on one or more chains, with address, decimals and USD price.',
      inputSchema: {
        chainId: z.string().regex(/^[A-Za-z0-9]+(,[A-Za-z0-9]+){0,19}$/).describe('Chain id or key, or a comma list of up to 20, e.g. "1,8453"'),
        search: z.string().min(1).max(64).optional().describe('Symbol, name or address to look for'),
        limit: limit(25, 200),
      },
      handler: async (p) =>
        toResult(await client.get('bridge', 'tokens', { chainId: p.chainId }), (d) =>
          shapeBridgeTokens(d, { search: p.search, limit: p.limit ?? 25 })),
    }),
    t({
      toolset: 'bridge', core: true, endpoints: ['bridge/quote'],
      name: 'steyble_bridge_quote',
      title: 'Bridge quote',
      description: 'Quote moving a token from one chain to another: output amount, duration, fees including the platform fee. The amount is in the source token\'s smallest unit. Cross-family transfers (EVM to Solana or Tron) need toAddress.',
      inputSchema: {
        fromChain: chainId.describe('Source chain id (see steyble_bridge_chains)'),
        toChain: chainId.describe('Destination chain id'),
        fromToken: z.string().min(1).max(64).describe('Source token address'),
        toToken: z.string().min(1).max(64).describe('Destination token address'),
        fromAmount: baseUnits,
        fromAddress: z.string().min(1).max(64).describe('Sender wallet on the source chain'),
        toAddress: z.string().min(1).max(64).optional().describe('Recipient on the destination chain; required across chain families'),
      },
      handler: async (p) => toResult(await client.call('bridge', 'quote', p)),
    }),
    t({
      toolset: 'bridge', endpoints: ['bridge/route'],
      name: 'steyble_bridge_routes',
      title: 'Bridge routes',
      description: 'Compare alternative cross-chain routes (bridges, steps, time, cost). Pass a chosen step to steyble_bridge_step_tx to build it.',
      inputSchema: {
        fromChain: chainId,
        toChain: chainId,
        fromToken: z.string().min(1).max(64),
        toToken: z.string().min(1).max(64),
        fromAmount: baseUnits,
        fromAddress: z.string().min(1).max(64),
        toAddress: z.string().min(1).max(64).optional(),
        slippage: z.number().min(0).max(1).optional().describe('Max slippage as a fraction, e.g. 0.03 for 3% (default)'),
      },
      handler: async (p) => toResult(await client.call('bridge', 'route', p)),
    }),
    t({
      toolset: 'bridge', core: true, endpoints: ['bridge/status'],
      name: 'steyble_bridge_status',
      title: 'Bridge transfer status',
      description: 'Track a cross-chain transfer by its source transaction hash: pending, done or failed, and the receiving transaction.',
      inputSchema: {
        txHash: z.string().min(1).max(128).describe('Source-chain transaction hash'),
        bridge: z.string().max(64).optional().describe('Bridge tool name from the quote, for a faster lookup'),
        fromChain: z.string().max(16).optional(),
        toChain: z.string().max(16).optional(),
      },
      handler: async (p) => toResult(await client.get('bridge', 'status', p)),
    }),
    t({
      toolset: 'tx', account: true, endpoints: ['bridge/step'],
      name: 'steyble_bridge_step_tx',
      title: 'Build bridge step',
      description: `Turn one step from steyble_bridge_routes into its transaction request. Pass the step object unchanged. ${UNSIGNED}`,
      inputSchema: { step: z.record(z.unknown()).describe('A step object exactly as steyble_bridge_routes returned it') },
      handler: async (p) => toResult(await client.call('bridge', 'step', p.step)),
    }),

    // exchange (Changelly, through bridge/exchange-*)
    t({
      toolset: 'exchange', endpoints: ['bridge/exchange-currencies'],
      name: 'steyble_exchange_currencies',
      title: 'Exchange currencies',
      description: 'Currencies available for crypto-to-crypto exchange (Changelly), as tickers like "btc" or "eth".',
      inputSchema: {},
      handler: async () => toResult(await client.call('bridge', 'exchange-currencies')),
    }),
    t({
      toolset: 'exchange', endpoints: ['bridge/exchange-pairs'],
      name: 'steyble_exchange_pairs',
      title: 'Exchange pair limits',
      description: 'Minimum and maximum amounts for exchanging one currency into another.',
      inputSchema: { from: z.string().min(1).max(32).describe('Ticker, e.g. "btc"'), to: z.string().min(1).max(32).describe('Ticker, e.g. "eth"') },
      handler: async (p) => toResult(await client.call('bridge', 'exchange-pairs', p)),
    }),
    t({
      toolset: 'exchange', endpoints: ['bridge/exchange-quote'],
      name: 'steyble_exchange_quote',
      title: 'Exchange quote',
      description: 'Quote a crypto-to-crypto exchange (e.g. BTC to ETH) across chains no bridge covers. amountFrom is a human amount ("0.5"), not smallest units.',
      inputSchema: {
        from: z.string().min(1).max(32),
        to: z.string().min(1).max(32),
        amountFrom: z.string().regex(/^[0-9]+(\.[0-9]+)?$/).describe('Human amount of the source currency, e.g. "0.5"'),
      },
      handler: async (p) => toResult(await client.call('bridge', 'exchange-quote', p)),
    }),
    t({
      toolset: 'exchange', endpoints: ['bridge/exchange-validate-address'],
      name: 'steyble_exchange_validate_address',
      title: 'Validate payout address',
      description: 'Check that an address (and memo/extraId) is valid for a currency before an exchange pays out to it.',
      inputSchema: { currency: z.string().min(1).max(32), address: z.string().min(1).max(128), extraId: z.string().max(128).optional() },
      handler: async (p) => toResult(await client.call('bridge', 'exchange-validate-address', p)),
    }),
    t({
      toolset: 'exchange', endpoints: ['bridge/exchange-status'],
      name: 'steyble_exchange_status',
      title: 'Exchange order status',
      description: 'Status of an exchange order by its id.',
      inputSchema: { id: z.string().min(1).max(128) },
      handler: async (p) => toResult(await client.call('bridge', 'exchange-status', p)),
    }),

    // predict
    t({
      toolset: 'predict', core: true, endpoints: ['predict/partner-markets'],
      name: 'steyble_predict_markets',
      title: 'Prediction markets',
      description: 'Browse open Polymarket markets with outcomes, prices, token ids, volume and liquidity. Each outcome\'s token_id feeds steyble_predict_quote and steyble_predict_price_history.',
      inputSchema: {
        tag_id: z.string().regex(/^[0-9]+$/).optional().describe('Polymarket tag id to filter by (e.g. from steyble_predict_events tags)'),
        live: z.boolean().optional().describe('Only markets in play now'),
        limit: limit(20, 100),
        offset: z.number().int().min(0).optional(),
      },
      handler: async (p) =>
        toResult(await client.get('predict', 'partner-markets', { tag_id: p.tag_id, live: p.live ? 'true' : undefined, limit: p.limit ?? 20, offset: p.offset })),
    }),
    t({
      toolset: 'predict', core: true, endpoints: ['predict/polymarket-events'],
      name: 'steyble_predict_events',
      title: 'Prediction events',
      description: 'Polymarket events, each grouping related markets (e.g. every candidate in one election), with condition ids and token ids. Sort by ending soon or keep live ones only.',
      inputSchema: {
        limit: limit(10, 50),
        offset: z.number().int().min(0).optional(),
        tag_id: z.string().regex(/^[0-9]+$/).optional(),
        exclude_tag_id: z.string().regex(/^[0-9]+(,[0-9]+){0,4}$/).optional().describe('Up to 5 comma-separated tag ids to leave out'),
        filter: z.enum(['live']).optional(),
        sort: z.enum(['ending_soon']).optional(),
      },
      handler: async (p) =>
        toResult(await client.get('predict', 'polymarket-events', { ...p, limit: p.limit ?? 10 }), shapePredictEvents),
    }),
    t({
      toolset: 'predict', core: true, endpoints: ['predict/partner-market-detail'],
      name: 'steyble_predict_market',
      title: 'Prediction market detail',
      description: 'One market in full: description, resolution timing, outcomes with prices and token ids, minimum order size. Give marketId or conditionId.',
      inputSchema: {
        marketId: z.string().max(128).optional(),
        conditionId: z.string().regex(/^0x[0-9a-fA-F]{64}$/).optional().describe('0x-prefixed 32-byte condition id'),
      },
      handler: async (p) => {
        if (!p.marketId && !p.conditionId) return toResult({ status: 400, data: { error: 'Give marketId or conditionId' } });
        return toResult(await client.get('predict', 'partner-market-detail', p));
      },
    }),
    t({
      toolset: 'predict', core: true, endpoints: ['predict/polymarket-quote'],
      name: 'steyble_predict_quote',
      title: 'Prediction quote',
      description: 'Price a Polymarket order from the live order book: base price, price with Steyble\'s markup, shares received and potential profit. Give the outcome\'s tokenId (or a conditionId for its first outcome). amount is USD.',
      inputSchema: {
        tokenId: z.string().regex(/^[0-9]{1,80}$/).optional().describe('Outcome token id (decimal string)'),
        conditionId: z.string().regex(/^0x[0-9a-fA-F]{64}$/).optional(),
        amount: z.number().positive().max(1_000_000).optional().describe('USD to spend (default 100)'),
        side: z.enum(['BUY', 'SELL']).optional(),
      },
      handler: async (p) => {
        if (!p.tokenId && !p.conditionId) return toResult({ status: 400, data: { error: 'Give tokenId or conditionId' } });
        return toResult(await client.get('predict', 'polymarket-quote', p));
      },
    }),
    t({
      toolset: 'predict', endpoints: ['predict/polymarket-prices-history'],
      name: 'steyble_predict_price_history',
      title: 'Prediction price history',
      description: 'Price history (probability over time) for up to 8 outcome tokens.',
      inputSchema: {
        tokenIds: z.array(z.string().regex(/^[0-9]{1,80}$/)).min(1).max(8),
        interval: z.enum(['1h', '6h', '1d', '1w', '1m', 'max']).optional().describe('Window (default 1d)'),
        fidelity: z.number().int().min(1).max(1440).optional().describe('Minutes per point'),
      },
      handler: async (p) => toResult(await client.get('predict', 'polymarket-prices-history', p)),
    }),
    t({
      toolset: 'predict', core: true, account: true, endpoints: ['predict/partner-positions'],
      name: 'steyble_predict_positions',
      title: 'Prediction positions',
      description: 'A user\'s Polymarket positions: open and resolved, value, redeemable winnings, by wallet.',
      inputSchema: { user_wallet: evmAddress, safe_address: evmAddress.optional() },
      handler: async (p) => toResult(await client.get('predict', 'partner-positions', p)),
    }),
    t({
      toolset: 'predict', account: true, endpoints: ['predict/partner-orders'],
      name: 'steyble_predict_orders',
      title: 'Prediction orders',
      description: 'A user\'s prediction orders placed through your integration and on Polymarket.',
      inputSchema: { user_wallet: evmAddress, safe_address: evmAddress.optional() },
      handler: async (p) => toResult(await client.get('predict', 'partner-orders', p)),
    }),
    t({
      toolset: 'predict', account: true, endpoints: ['predict/partner-balances'],
      name: 'steyble_predict_balances',
      title: 'Prediction trading balance',
      description: 'What a user can trade with on Polymarket: pUSD/USDC balances of their trading wallet, and whether a migration is needed.',
      inputSchema: { user_wallet: evmAddress, safe_address: evmAddress.optional() },
      handler: async (p) => toResult(await client.get('predict', 'partner-balances', p)),
    }),
    t({
      toolset: 'predict', account: true, endpoints: ['predict/partner-session'],
      name: 'steyble_predict_trading_account',
      title: 'Prediction trading account',
      description: 'Whether a wallet has a Polymarket trading account set up (deposit wallet, deployment, credentials). Read-only lookup.',
      inputSchema: { user_wallet: evmAddress },
      handler: async (p) => toResult(await client.get('predict', 'partner-session', p)),
    }),
    t({
      toolset: 'predict', endpoints: ['predict/partner-parlay-markets'],
      name: 'steyble_predict_parlay_markets',
      title: 'Parlay markets',
      description: 'Games and markets a Polymarket parlay (Combo) can take its picks from, by sport, league or search. Each market has two legs; a pick is one leg\'s position_id. Markets that share an exclusive_set exclude each other: take one pick per set. When has_more_markets is true, ask again with event set to that event\'s key. Quotes and orders go to Polymarket from the user\'s own wallet.',
      inputSchema: {
        category: z.enum(PARLAY_CATEGORIES).optional().describe('Default all'),
        league: z.string().regex(/^[a-z0-9-]{1,24}$/).optional().describe('A league id from the chosen category\'s leagues'),
        q: z.string().min(1).max(80).optional().describe('Search text'),
        event: z.string().regex(/^[a-z0-9-]{1,160}$/).optional().describe('One game\'s key, for all its markets'),
        limit: limit(12, 30),
        offset: z.number().int().min(0).max(100_000).optional(),
      },
      handler: async (p) => toResult(await client.get('predict', 'partner-parlay-markets', p)),
    }),
    t({
      toolset: 'predict', account: true, endpoints: ['predict/partner-parlay-positions'],
      name: 'steyble_predict_parlay_positions',
      title: 'Parlay positions',
      description: 'The parlays a user holds on Polymarket, across their trading wallets: each pick\'s status, cost, payout if every pick wins, and whether it can be claimed. steyble_predict_positions leaves parlays out.',
      inputSchema: { user_wallet: evmAddress, safe_address: evmAddress.optional() },
      handler: async (p) => toResult(await client.get('predict', 'partner-parlay-positions', p)),
    }),

    // perps
    t({
      toolset: 'perps', core: true, endpoints: ['perps/markets'],
      name: 'steyble_perps_markets',
      title: 'Perpetual markets',
      description: 'Hyperliquid perpetual markets with mark price, max leverage and size decimals.',
      inputSchema: { symbols: symbols.describe('Only these coins, e.g. ["BTC","ETH"]'), limit: limit(50, 300) },
      handler: async (p) =>
        toResult(await client.call('perps', 'markets'), (d) => shapeList(d, 'markets', { symbols: p.symbols, limit: p.limit ?? 50 })),
    }),
    t({
      toolset: 'perps', endpoints: ['perps/hip3Markets'],
      name: 'steyble_perps_hip3_markets',
      title: 'HIP-3 markets',
      description: 'Builder-deployed (HIP-3) perpetual markets on Hyperliquid that Steyble lists, optionally for one dex.',
      inputSchema: { dex: z.string().min(1).max(32).optional() },
      handler: async (p) => toResult(await client.call('perps', 'hip3Markets', p)),
    }),
    t({
      toolset: 'perps', core: true, endpoints: ['perps/prices'],
      name: 'steyble_perps_prices',
      title: 'Perpetual prices',
      description: 'Current Hyperliquid mid prices by coin.',
      inputSchema: { symbols: symbols.describe('Only these coins, e.g. ["BTC","ETH"]; all when omitted') },
      handler: async (p) => toResult(await client.call('perps', 'prices'), (d) => shapePrices(d, p.symbols)),
    }),
    t({
      toolset: 'perps', core: true, endpoints: ['perps/quote'],
      name: 'steyble_perps_quote',
      title: 'Perpetual fee quote',
      description: 'Fees for a perpetual order of a given USD size: platform (builder) fee, Hyperliquid fee, total. size is USD notional, not coins.',
      inputSchema: {
        symbol: z.string().min(1).max(32).describe('Coin, e.g. "BTC"'),
        size: z.string().regex(/^[0-9]+(\.[0-9]+)?$/).describe('Order size in USD, e.g. "1000"'),
      },
      handler: async (p) => toResult(await client.call('perps', 'quote', p)),
    }),
    t({
      toolset: 'perps', core: true, account: true, endpoints: ['perps/userState'],
      name: 'steyble_perps_account',
      title: 'Perpetual account',
      description: 'A Hyperliquid account\'s margin summary and open positions.',
      inputSchema: { userAddress: evmAddress },
      handler: async (p) => toResult(await client.call('perps', 'userState', p)),
    }),
    t({
      toolset: 'perps', account: true, endpoints: ['perps/openOrders'],
      name: 'steyble_perps_open_orders',
      title: 'Perpetual open orders',
      description: 'A Hyperliquid account\'s open orders.',
      inputSchema: { userAddress: evmAddress },
      handler: async (p) => toResult(await client.call('perps', 'openOrders', p)),
    }),
    t({
      toolset: 'perps', account: true, endpoints: ['perps/checkBuilderApproval'],
      name: 'steyble_perps_builder_approval',
      title: 'Builder fee approval',
      description: 'Whether an account has approved Steyble\'s builder fee on Hyperliquid, which its first order through your integration needs.',
      inputSchema: { userAddress: evmAddress },
      handler: async (p) => toResult(await client.call('perps', 'checkBuilderApproval', p)),
    }),

    // earn
    t({
      toolset: 'earn', core: true, endpoints: ['stake/stats'],
      name: 'steyble_stake_stats',
      title: 'Lido staking stats',
      description: 'Lido stETH APR, total value locked, token addresses and the platform fee (Ethereum mainnet).',
      inputSchema: { chainId: chainId.optional().describe('Default 1; Lido stats exist for Ethereum only') },
      handler: async (p) => toResult(await client.get('stake', 'stats', { chainId: p.chainId ?? 1 })),
    }),
    t({
      toolset: 'earn', endpoints: ['stake/protocols'],
      name: 'steyble_stake_protocols',
      title: 'Staking and lending protocols',
      description: 'Protocols available for staking and lending on a chain (Lido, Aave, Compound), with the platform fee.',
      inputSchema: { chainId: chainId.optional().describe('Default 1') },
      handler: async (p) => toResult(await client.get('stake', 'protocols', { chainId: p.chainId ?? 1 })),
    }),
    t({
      toolset: 'earn', core: true, endpoints: ['stake/quote'],
      name: 'steyble_stake_quote',
      title: 'Lido stake quote',
      description: 'Quote staking ETH with Lido: stETH received, APR, platform fee. amount is wei (1 ETH = "1000000000000000000"); Ethereum mainnet only.',
      inputSchema: { chainId: chainId.optional().describe('Must be 1 (default)'), amount: baseUnits, userWallet: evmAddress.optional() },
      handler: async (p) => toResult(await client.call('stake', 'quote', { ...p, chainId: p.chainId ?? 1 })),
    }),
    t({
      toolset: 'earn', core: true, endpoints: ['stake/defi-quote'],
      name: 'steyble_defi_quote',
      title: 'Lending quote',
      description: 'Quote a lend, borrow, withdraw or repay on Aave or Compound (or a Lido stake): amounts, APY, output token, platform fee.',
      inputSchema: {
        chainId,
        action: z.enum(['lend', 'borrow', 'stake', 'withdraw', 'repay']),
        protocol: z.enum(['lido', 'aave', 'compound']),
        assetAddress: evmAddress,
        assetSymbol: z.string().min(1).max(32),
        assetDecimals: z.number().int().min(0).max(36),
        amount: baseUnits,
        userWallet: evmAddress.optional(),
      },
      handler: async (p) => toResult(await client.call('stake', 'defi-quote', p)),
    }),
    t({
      toolset: 'earn', endpoints: ['yield-xyz/yields'],
      name: 'steyble_yield_list',
      title: 'Find yields',
      description: 'Find staking, lending, vault and restaking yields across 70+ networks (Yield.xyz), with reward rate and token. Use the id with steyble_yield_details.',
      inputSchema: {
        network: z.string().min(1).max(40).optional().describe('e.g. "ethereum", "base", "solana", "cosmos"'),
        type: z.string().min(1).max(40).optional().describe('e.g. "staking", "lending", "vault", "liquid-staking", "restaking"'),
        token: z.string().min(1).max(20).optional().describe('Token symbol, e.g. "ETH"'),
        limit: limit(20, 100),
        offset: z.number().int().min(0).optional(),
      },
      handler: async (p) =>
        toResult(await client.get('yield-xyz', 'yields', { ...p, limit: p.limit ?? 20 }), (d) => shapeYields(d, p.limit ?? 20)),
    }),
    t({
      toolset: 'earn', endpoints: ['yield-xyz/yields'],
      name: 'steyble_yield_details',
      title: 'Yield details',
      description: 'One yield in full: reward rate and its parts, lockup and cooldown, entry and exit arguments, fees.',
      inputSchema: { yieldId: pathId.describe('Yield id, e.g. "ethereum-eth-lido-staking"') },
      handler: async (p) => toResult(await client.get('yield-xyz', `yields/${encodeURIComponent(p.yieldId)}`)),
    }),
    t({
      toolset: 'earn', endpoints: ['yield-xyz/yields'],
      name: 'steyble_yield_validators',
      title: 'Yield validators',
      description: 'Validators for a staking yield that needs one chosen, with commission and status.',
      inputSchema: { yieldId: pathId },
      handler: async (p) => toResult(await client.get('yield-xyz', `yields/${encodeURIComponent(p.yieldId)}/validators`)),
    }),
    t({
      toolset: 'earn', account: true, endpoints: ['yield-xyz/balances'],
      name: 'steyble_yield_position',
      title: 'Yield position',
      description: 'A wallet\'s balances in one yield: active, entering, exiting, claimable rewards.',
      inputSchema: { yieldId: pathId, address: z.string().min(1).max(128) },
      handler: async (p) =>
        toResult(await client.call('yield-xyz', `balances/${encodeURIComponent(p.yieldId)}`, { address: p.address })),
    }),
    t({
      toolset: 'earn', endpoints: ['yield-xyz/transactions'],
      name: 'steyble_yield_transaction',
      title: 'Yield transaction status',
      description: 'Status of a Yield.xyz transaction by the id an enter or exit action returned.',
      inputSchema: { transactionId: pathId },
      handler: async (p) => toResult(await client.get('yield-xyz', `transactions/${encodeURIComponent(p.transactionId)}`)),
    }),
    t({
      toolset: 'tx', account: true, endpoints: ['stake/build'],
      name: 'steyble_stake_build_tx',
      title: 'Build Lido stake',
      description: `Build a Lido stake: the stake transaction and the platform fee transfer. amount is wei. ${UNSIGNED}`,
      inputSchema: { chainId: chainId.optional().describe('Must be 1 (default)'), amount: baseUnits, fromAddress: evmAddress, userWallet: evmAddress.optional() },
      handler: async (p) => toResult(await client.call('stake', 'build', { ...p, chainId: p.chainId ?? 1 })),
    }),
    t({
      toolset: 'tx', account: true, endpoints: ['stake/defi-build'],
      name: 'steyble_defi_build_tx',
      title: 'Build lending transaction',
      description: `Build an Aave/Compound lend, borrow, withdraw or repay (or Lido stake), with the fee transfer when one applies. ${UNSIGNED}`,
      inputSchema: {
        chainId,
        action: z.enum(['lend', 'borrow', 'stake', 'withdraw', 'repay']),
        protocol: z.enum(['lido', 'aave', 'compound']),
        assetAddress: evmAddress,
        assetSymbol: z.string().min(1).max(32),
        assetDecimals: z.number().int().min(0).max(36),
        amount: baseUnits,
        fromAddress: evmAddress,
        userWallet: evmAddress.optional(),
      },
      handler: async (p) => toResult(await client.call('stake', 'defi-build', p)),
    }),
    ...(['enter', 'exit'] as const).map((kind) =>
      t({
        toolset: 'tx', account: true, endpoints: [`yield-xyz/actions/${kind}`],
        name: `steyble_yield_${kind}_tx`,
        title: kind === 'enter' ? 'Build yield deposit' : 'Build yield withdrawal',
        description: `Build the transactions to ${kind === 'enter' ? 'enter' : 'exit'} a yield (Yield.xyz). amount is a human amount of the yield's token ("1.5"). ${UNSIGNED}`,
        inputSchema: {
          yieldId: pathId,
          address: z.string().min(1).max(128).describe('The wallet entering or exiting'),
          amount: z.string().regex(/^[0-9]+(\.[0-9]+)?$/).describe('Human amount, e.g. "1.5"'),
          validatorAddress: z.string().min(1).max(128).optional().describe('For yields that need a validator'),
        },
        handler: async (p) =>
          toResult(
            await client.call('yield-xyz', `actions/${kind}`, {
              yieldId: p.yieldId,
              address: p.address,
              arguments: { amount: p.amount, ...(p.validatorAddress ? { validatorAddress: p.validatorAddress } : {}) },
            }),
          ),
      }),
    ),
    t({
      toolset: 'tx', account: true, endpoints: ['tokenswap/order'],
      name: 'steyble_solana_swap_order_tx',
      title: 'Build Solana swap',
      description: `Build a Solana token swap (Jupiter Ultra). One side must be SOL, USDC or USDT; amount is in the input mint's smallest unit (lamports for SOL). ${UNSIGNED}`,
      inputSchema: {
        inputMint: z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/),
        outputMint: z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/),
        amount: z.string().regex(/^[1-9][0-9]{0,30}$/).describe('Smallest-unit integer, e.g. "1000000000" for 1 SOL'),
        taker: z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/).describe('The Solana wallet that signs'),
        gasless: z.boolean().optional(),
      },
      handler: async (p) => toResult(await client.call('tokenswap', 'order', p)),
    }),

    // ramps
    t({
      toolset: 'ramps', core: true, endpoints: ['onramp/quote'],
      name: 'steyble_onramp_quote',
      title: 'Buy crypto quote',
      description: 'Compare offers to buy crypto with fiat across providers: crypto received, fees, rate, by payment method and country. US buyers need state.',
      inputSchema: {
        fiatCurrency: z.string().regex(/^[A-Za-z]{3}$/).describe('e.g. "USD", "EUR"'),
        fiatAmount: z.number().positive(),
        cryptoSymbol: z.string().min(1).max(20).describe('e.g. "USDC", "ETH"'),
        chainId: chainId.describe('Chain to receive on, e.g. 1 or 8453'),
        destinationAddress: z.string().min(1).max(128).describe('Wallet that receives the crypto'),
        paymentMethod: z.enum(['card', 'apple_pay', 'google_pay', 'sepa', 'ach', 'wire', 'pix']),
        countryCode: z.string().regex(/^[A-Za-z]{2}$/),
        state: z.string().max(8).optional().describe('ISO 3166-2 state, required for the US, e.g. "US-NY"'),
      },
      handler: async (p) => toResult(await client.call('onramp', 'quote', p)),
    }),
    t({
      toolset: 'ramps', core: true, endpoints: ['offramp/quote'],
      name: 'steyble_offramp_quote',
      title: 'Sell crypto quote',
      description: 'Compare offers to sell crypto for fiat: fiat received, fees and rate, by payout method and country. cryptoAmount is a human amount.',
      inputSchema: {
        cryptoSymbol: z.string().min(1).max(20),
        chainId,
        cryptoAmount: z.string().regex(/^[0-9]+(\.[0-9]+)?$/).describe('Human amount, e.g. "250"'),
        payoutCurrency: z.string().regex(/^[A-Za-z]{3}$/),
        payoutMethod: z.enum(['sepa', 'ach', 'wire', 'pix', 'card']),
        countryCode: z.string().regex(/^[A-Za-z]{2}$/),
        state: z.string().max(8).optional(),
        allMethods: z.boolean().optional().describe('Also return offers for every payout method'),
      },
      handler: async (p) => toResult(await client.call('offramp', 'quote', p)),
    }),
    t({
      toolset: 'ramps', endpoints: ['rates/quote'],
      name: 'steyble_rates_quote',
      title: 'Fiat rate',
      description: 'What an amount of USD, EUR or GBP buys in USDC, USDT or ADA, with the source and expiry.',
      inputSchema: { from: z.enum(['USD', 'EUR', 'GBP']), to: z.enum(['USDC', 'USDT', 'ADA']), amount: z.number().positive() },
      handler: async (p) => toResult(await client.get('rates', 'quote', p)),
    }),
    t({
      toolset: 'ramps', endpoints: ['rates/currencies'],
      name: 'steyble_rates_currencies',
      title: 'Rate currencies',
      description: 'Fiat currencies and assets the rates service prices.',
      inputSchema: {},
      handler: async () => toResult(await client.get('rates', 'currencies')),
    }),

    // wallet and portfolio
    t({
      toolset: 'wallet', core: true, account: true, endpoints: ['wallet/balances'],
      name: 'steyble_wallet_balances',
      title: 'Wallet balances',
      description: 'Live token balances with USD values for an EVM address (across chains), a Tron address and/or a Solana address.',
      inputSchema: {
        address: evmAddress.optional(),
        tron: z.string().regex(/^T[1-9A-HJ-NP-Za-km-z]{33}$/).optional(),
        solana: z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/).optional(),
        chains: z.array(chainId).max(20).optional().describe('EVM chain ids; default 1,137,42161,10,8453,56'),
      },
      handler: async (p) => {
        if (!p.address && !p.tron && !p.solana) return toResult({ status: 400, data: { error: 'Give address, tron or solana' } });
        return toResult(await client.get('wallet', 'balances', p));
      },
    }),
    t({
      toolset: 'wallet', account: true, endpoints: ['portfolio/summary'],
      name: 'steyble_portfolio_summary',
      title: 'Portfolio summary',
      description: 'Total USD value and priced holdings of an EVM address across chains.',
      inputSchema: { address: evmAddress, chains: z.array(chainId).max(20).optional() },
      handler: async (p) => toResult(await client.get('portfolio', 'summary', p)),
    }),
    t({
      toolset: 'wallet', account: true, endpoints: ['portfolio/history'],
      name: 'steyble_portfolio_history',
      title: 'Portfolio history',
      description: 'Daily USD value of an EVM address over the last 1–90 days.',
      inputSchema: { address: evmAddress, days: z.number().int().min(1).max(90).optional().describe('Default 30'), chains: z.array(chainId).max(20).optional() },
      handler: async (p) => toResult(await client.get('portfolio', 'history', p)),
    }),
    t({
      toolset: 'wallet', account: true, endpoints: ['portfolio/pnl'],
      name: 'steyble_portfolio_pnl',
      title: 'Portfolio profit and loss',
      description: 'Cost basis, realised and unrealised profit and loss (FIFO) for an EVM address, optionally with daily history.',
      inputSchema: { address: evmAddress, days: z.number().int().min(1).max(90).optional(), chains: z.array(chainId).max(20).optional() },
      handler: async (p) => toResult(await client.get('portfolio', 'pnl', p)),
    }),

    // hyperliquid spot, staking, vaults
    t({
      toolset: 'hyperliquid', endpoints: ['hlspot/markets'],
      name: 'steyble_hl_spot_markets',
      title: 'Hyperliquid spot markets',
      description: 'Hyperliquid spot pairs. A pair\'s asset id for orders is 10000 + its index.',
      inputSchema: { limit: limit(100, 500) },
      handler: async (p) => toResult(await client.call('hlspot', 'markets'), (d) => shapeList(d, 'markets', { limit: p.limit ?? 100, field: 'name' })),
    }),
    t({
      toolset: 'hyperliquid', endpoints: ['hlspot/prices'],
      name: 'steyble_hl_spot_prices',
      title: 'Hyperliquid spot prices',
      description: 'Hyperliquid mid prices, including spot pairs (keys like "@107").',
      inputSchema: { symbols: symbols },
      handler: async (p) => toResult(await client.call('hlspot', 'prices'), (d) => shapePrices(d, p.symbols)),
    }),
    t({
      toolset: 'hyperliquid', endpoints: ['hlspot/quote'],
      name: 'steyble_hl_spot_quote',
      title: 'Hyperliquid spot fee quote',
      description: 'Fees for a spot order of a given USD size. size is USD notional.',
      inputSchema: { symbol: z.string().min(1).max(32), size: z.string().regex(/^[0-9]+(\.[0-9]+)?$/) },
      handler: async (p) => toResult(await client.call('hlspot', 'quote', p)),
    }),
    t({
      toolset: 'hyperliquid', account: true, endpoints: ['hlspot/spotState'],
      name: 'steyble_hl_spot_balances',
      title: 'Hyperliquid spot balances',
      description: 'An account\'s Hyperliquid spot token balances.',
      inputSchema: { userAddress: evmAddress },
      handler: async (p) => toResult(await client.call('hlspot', 'spotState', p)),
    }),
    t({
      toolset: 'hyperliquid', account: true, endpoints: ['hlspot/openOrders'],
      name: 'steyble_hl_spot_open_orders',
      title: 'Hyperliquid spot open orders',
      description: 'An account\'s open Hyperliquid spot orders.',
      inputSchema: { userAddress: evmAddress },
      handler: async (p) => toResult(await client.call('hlspot', 'openOrders', p)),
    }),
    t({
      toolset: 'hyperliquid', account: true, endpoints: ['hlspot/checkBuilderApproval'],
      name: 'steyble_hl_spot_builder_approval',
      title: 'Spot builder fee approval',
      description: 'Whether an account has approved Steyble\'s builder fee for Hyperliquid spot orders.',
      inputSchema: { userAddress: evmAddress },
      handler: async (p) => toResult(await client.call('hlspot', 'checkBuilderApproval', p)),
    }),
    t({
      toolset: 'hyperliquid', endpoints: ['hlstake/validators'],
      name: 'steyble_hl_stake_validators',
      title: 'HYPE validators',
      description: 'Hyperliquid validators with stake, commission, APR and whether active.',
      inputSchema: {},
      handler: async () => toResult(await client.call('hlstake', 'validators')),
    }),
    t({
      toolset: 'hyperliquid', account: true, endpoints: ['hlstake/summary'],
      name: 'steyble_hl_stake_summary',
      title: 'HYPE staking summary',
      description: 'An account\'s HYPE delegations and staking summary.',
      inputSchema: { userAddress: evmAddress },
      handler: async (p) => toResult(await client.call('hlstake', 'summary', p)),
    }),
    t({
      toolset: 'hyperliquid', account: true, endpoints: ['hlstake/rewards'],
      name: 'steyble_hl_stake_rewards',
      title: 'HYPE staking rewards',
      description: 'An account\'s HYPE staking rewards history.',
      inputSchema: { userAddress: evmAddress },
      handler: async (p) => toResult(await client.call('hlstake', 'rewards', p)),
    }),
    t({
      toolset: 'hyperliquid', endpoints: ['hlstake/quote'],
      name: 'steyble_hl_stake_quote',
      title: 'HYPE staking fee quote',
      description: 'Platform fee for staking a given USD amount of HYPE.',
      inputSchema: { amountUsd: z.number().min(0), userWallet: evmAddress.optional() },
      handler: async (p) => toResult(await client.call('hlstake', 'quote', p)),
    }),
    t({
      toolset: 'hyperliquid', endpoints: ['hlvaults/list'],
      name: 'steyble_hl_vaults',
      title: 'Hyperliquid vaults',
      description: 'Hyperliquid vaults (follow a leader\'s trading) with TVL, APR and leader.',
      inputSchema: { limit: limit(50, 200) },
      handler: async (p) => toResult(await client.call('hlvaults', 'list', { limit: p.limit ?? 50 })),
    }),
    t({
      toolset: 'hyperliquid', endpoints: ['hlvaults/details'],
      name: 'steyble_hl_vault_details',
      title: 'Hyperliquid vault detail',
      description: 'One vault in full: performance, followers, leader, and a user\'s share when userAddress is given.',
      inputSchema: { vaultAddress: evmAddress, userAddress: evmAddress.optional() },
      handler: async (p) => toResult(await client.call('hlvaults', 'details', p)),
    }),
    t({
      toolset: 'hyperliquid', account: true, endpoints: ['hlvaults/equities'],
      name: 'steyble_hl_vault_equities',
      title: 'Vault equity',
      description: 'An account\'s equity in every Hyperliquid vault it follows.',
      inputSchema: { userAddress: evmAddress },
      handler: async (p) => toResult(await client.call('hlvaults', 'equities', p)),
    }),
    t({
      toolset: 'hyperliquid', endpoints: ['hlvaults/quote'],
      name: 'steyble_hl_vault_quote',
      title: 'Vault deposit fee quote',
      description: 'Platform fee for depositing a given USD amount into a vault.',
      inputSchema: { amountUsd: z.number().min(0), userWallet: evmAddress.optional() },
      handler: async (p) => toResult(await client.call('hlvaults', 'quote', p)),
    }),

    // cardano
    t({
      toolset: 'cardano', endpoints: ['cardano/info'],
      name: 'steyble_cardano_info',
      title: 'Cardano chain info',
      description: 'Cardano chain tip, epoch and era, with a pointer to ADA staking yields.',
      inputSchema: {},
      handler: async () => toResult(await client.get('cardano', 'info')),
    }),
    t({
      toolset: 'cardano', endpoints: ['cardano/pools'],
      name: 'steyble_cardano_pools',
      title: 'Cardano stake pools',
      description: 'Cardano stake pools ranked by active stake, with margin, pledge and saturation.',
      inputSchema: { limit: limit(25, 100), offset: z.number().int().min(0).optional(), maxSaturation: z.number().min(0).max(2).optional().describe('Leave out pools above this saturation, e.g. 0.9') },
      handler: async (p) => toResult(await client.get('cardano', 'pools', p)),
    }),
    t({
      toolset: 'cardano', account: true, endpoints: ['cardano/balance'],
      name: 'steyble_cardano_balance',
      title: 'Cardano balance',
      description: 'ADA balance of a Cardano payment address (addr1…).',
      inputSchema: { address: z.string().regex(/^addr(_test)?1[0-9a-z]{20,120}$/) },
      handler: async (p) => toResult(await client.get('cardano', 'balance', p)),
    }),
    t({
      toolset: 'cardano', account: true, endpoints: ['cardano/delegation'],
      name: 'steyble_cardano_delegation',
      title: 'Cardano delegation',
      description: 'Which pool an address delegates to, registered state, and available rewards. Takes a payment (addr1…) or stake (stake1…) address.',
      inputSchema: { address: z.string().regex(/^(addr|stake)(_test)?1[0-9a-z]{20,120}$/) },
      handler: async (p) => toResult(await client.get('cardano', 'delegation', p)),
    }),

    // collectibles
    t({
      toolset: 'collectibles', endpoints: ['collectibles/config'],
      name: 'steyble_collectibles_config',
      title: 'Collectibles terms',
      description: 'How collectibles trade: network (Solana), currency (USDC), the Steyble fee rate and which actions carry it, and whether physical redemption is available.',
      inputSchema: {},
      handler: async () => toResult(await client.get('collectibles', 'config')),
    }),
    t({
      toolset: 'collectibles', endpoints: ['collectibles/market'],
      name: 'steyble_collectibles_market',
      title: 'Collectibles marketplace',
      description: 'Browse graded trading cards for sale (Collector Crypt, on Solana): name, set, year, grade, image and listing price in USDC. Page with nextCursor. Buying runs in the user\'s own wallet, not through this tool.',
      inputSchema: {
        search: z.string().min(1).max(120).optional().describe('Search text, e.g. "Charizard PSA 10"'),
        category: z.string().min(1).max(60).optional().describe('e.g. "Pokemon"'),
        sort: z.enum(COLLECTIBLE_SORTS).optional().describe('Default listedDateDesc'),
        minPrice: z.number().min(0).optional().describe('USDC'),
        maxPrice: z.number().positive().optional().describe('USDC'),
        limit: limit(24, 60),
        cursor: z.string().min(1).max(512).optional().describe('nextCursor from the previous page'),
      },
      handler: async (p) => toResult(await client.get('collectibles', 'market', p)),
    }),
    t({
      toolset: 'collectibles', endpoints: ['collectibles/card'],
      name: 'steyble_collectibles_card',
      title: 'Collectible card',
      description: 'One card by its NFT address: details, grade, listing price in USDC, status and open offers.',
      inputSchema: { nft: solanaAddress.describe('The card\'s NFT address') },
      handler: async (p) => toResult(await client.get('collectibles', 'card', p)),
    }),
    t({
      toolset: 'collectibles', endpoints: ['collectibles/packs'],
      name: 'steyble_collectibles_packs',
      title: 'Mystery packs',
      description: 'Mystery packs on sale: price in USDC, expected value, buyback percentage, odds and stock by rarity.',
      inputSchema: {},
      handler: async () => toResult(await client.get('collectibles', 'packs')),
    }),
    t({
      toolset: 'collectibles', account: true, endpoints: ['collectibles/portfolio'],
      name: 'steyble_collectibles_portfolio',
      title: 'Collectibles held',
      description: 'The cards a Solana wallet holds, with the buyback amount where one is offered.',
      inputSchema: { wallet: solanaAddress, cursor: z.string().min(1).max(512).optional().describe('nextCursor from the previous page') },
      handler: async (p) => toResult(await client.get('collectibles', 'portfolio', p)),
    }),
    t({
      toolset: 'collectibles', account: true, endpoints: ['collectibles/offers'],
      name: 'steyble_collectibles_offers',
      title: 'Collectible offers',
      description: 'Offers a Solana wallet has made on cards (side buyer, the default) or received on its own cards (side seller).',
      inputSchema: { wallet: solanaAddress, side: z.enum(['buyer', 'seller']).optional() },
      handler: async (p) => toResult(await client.get('collectibles', 'offers', p)),
    }),

    // spend
    t({
      toolset: 'spend', endpoints: ['spend/catalog'],
      name: 'steyble_spend_catalog',
      title: 'Gift card catalogue',
      description: 'Gift card, mobile top-up and eSIM brands available in a country.',
      inputSchema: {
        country: z.string().regex(/^[A-Za-z]{2}$/).optional().describe('Default US'),
        category: z.string().min(1).max(40).optional(),
        q: z.string().min(1).max(64).optional().describe('Search text'),
        limit: limit(50, 200),
      },
      handler: async (p) =>
        toResult(await client.get('spend', 'catalog', { country: p.country, category: p.category, q: p.q }), (d) =>
          shapeList(d, 'brands', { limit: p.limit ?? 50 })),
    }),
    t({
      toolset: 'spend', endpoints: ['spend/products'],
      name: 'steyble_spend_products',
      title: 'Gift card products',
      description: 'Denominations and products of one brand from the catalogue.',
      inputSchema: { brandId: z.string().min(1).max(200), country: z.string().regex(/^[A-Za-z]{2}$/).optional(), coin: z.string().max(32).optional() },
      handler: async (p) => toResult(await client.get('spend', `products/${encodeURIComponent(p.brandId)}`, { country: p.country, coin: p.coin })),
    }),
    t({
      toolset: 'spend', endpoints: ['spend/quote'],
      name: 'steyble_spend_quote',
      title: 'Gift card price',
      description: 'Crypto price of a gift card, top-up or eSIM denomination. Phone top-ups need the beneficiary number to price.',
      inputSchema: {
        productId: z.string().min(1).max(200),
        brandName: z.string().min(1).max(200).optional(),
        denomination: z.string().min(1).max(64).describe('e.g. "100 USD", or "range" with faceValue'),
        faceValue: z.number().positive().optional(),
        country: z.string().regex(/^[A-Za-z]{2}$/).optional(),
        payToken: z.string().min(1).max(32).describe('e.g. "USDC"'),
        payNetwork: z.string().min(1).max(64).describe('e.g. "polygon"'),
        beneficiary: z.string().min(3).max(320).optional(),
      },
      handler: async (p) => toResult(await client.call('spend', 'quote', p)),
    }),

    // payments
    t({
      toolset: 'payments', account: true, endpoints: ['payments/session'],
      name: 'steyble_payment_session',
      title: 'Payment session',
      description: 'One of your checkout sessions: amount, chains, status (open, paid, expired) and the paying transaction.',
      inputSchema: { sessionId: z.string().uuid() },
      handler: async (p) => toResult(await client.get('payments', `session/${p.sessionId}`)),
    }),
    t({
      toolset: 'payments', account: true, endpoints: ['payments/sessions'],
      name: 'steyble_payment_sessions',
      title: 'Payment sessions',
      description: 'Your recent checkout sessions, newest first.',
      inputSchema: { limit: limit(20, 100), cursor: z.string().datetime().optional().describe('nextCursor from the previous page') },
      handler: async (p) => toResult(await client.get('payments', 'sessions', p)),
    }),

    // society
    t({
      toolset: 'society', account: true, endpoints: ['society/profile'],
      name: 'steyble_society_profile',
      title: 'Rewards profile',
      description: 'One of your users\' rewards profile: XP, level, tier, sparks.',
      inputSchema: { user_wallet: evmAddress },
      handler: async (p) => toResult(await client.get('society', 'profile', { user_wallet: p.user_wallet.toLowerCase() })),
    }),
    t({
      toolset: 'society', endpoints: ['society/leaderboard'],
      name: 'steyble_society_leaderboard',
      title: 'Rewards leaderboard',
      description: 'Your users ranked by XP or seasonal XP.',
      inputSchema: { metric: z.enum(['xp', 'seasonal_xp']).optional(), limit: limit(25, 100) },
      handler: async (p) => toResult(await client.get('society', 'leaderboard', p)),
    }),
    t({
      toolset: 'society', account: true, endpoints: ['society/achievements'],
      name: 'steyble_society_achievements',
      title: 'Rewards achievements',
      description: 'Achievements one of your users has unlocked.',
      inputSchema: { user_wallet: evmAddress },
      handler: async (p) => toResult(await client.get('society', 'achievements', { user_wallet: p.user_wallet.toLowerCase() })),
    }),

    // partner
    t({
      toolset: 'partner', account: true, endpoints: ['wallet/partner-stats'],
      name: 'steyble_partner_earnings',
      title: 'Your earnings',
      description: 'Your integration\'s totals: volume, platform fees, your earnings, transaction count, verified vs pending.',
      inputSchema: {},
      handler: async () => toResult(await client.get('wallet', 'partner-stats')),
    }),
    t({
      toolset: 'partner', account: true, endpoints: ['wallet/partner-wallets'],
      name: 'steyble_partner_wallets',
      title: 'Your users\' wallets',
      description: 'Wallets that used your integration, with volume, fees, products used and your labels.',
      inputSchema: {
        limit: limit(50, 200),
        offset: z.number().int().min(0).optional(),
        sort: z.enum(['last_active', 'volume_desc', 'first_seen']).optional(),
        product: z.string().max(40).optional(),
        since: z.string().datetime().optional(),
        label: z.string().max(100).optional(),
        tag: z.string().max(100).optional(),
      },
      handler: async (p) => toResult(await client.get('wallet', 'partner-wallets', p)),
    }),
    t({
      toolset: 'partner', account: true, endpoints: ['wallet/partner-wallet-stats'],
      name: 'steyble_partner_wallet_stats',
      title: 'One user\'s activity',
      description: 'One wallet\'s volume, fees and last 20 activities through your integration.',
      inputSchema: { wallet: evmAddress, since: z.string().datetime().optional() },
      handler: async (p) => toResult(await client.get('wallet', 'partner-wallet-stats', p)),
    }),
  ];
}

/**
 * Gateway actions of live services deliberately not exposed, with the reason. `tests/platform.test.ts` fails when a
 * `/v1` action is neither a tool endpoint nor listed here. Changing a reason here is a scope decision: write tools
 * need a security review first.
 */
export const NOT_EXPOSED: Record<string, string> = {
  'bridge/exchange-create': 'Creates an exchange order with a deposit address (a write); pending MCP write review.',
  'predict/polymarket-place-order': 'Records an order placement (a write).',
  'predict/track-polymarket-order': 'Records an order and a pending revenue row (a write).',
  'predict/save-polymarket-session': 'Stores trading credentials; needs the user\'s wallet signature.',
  'predict/get-polymarket-session': 'Returns trading credentials; needs the user\'s wallet signature.',
  'predict/platform-revenue-withdraw': 'Operator only.',
  'predict/platform-stats': 'Operator only.',
  'predict/settle-bets': 'Operator only; settles and pays out bets.',
  'predict/partner-place-order': 'Records an order (a write).',
  'predict/partner-session-setup': 'Writes a trading session; needs the user\'s signature.',
  'predict/partner-enable-trading': 'Deploys or approves the user\'s trading wallet.',
  'predict/partner-nonce': 'Only meaningful with partner-session-setup, which is not exposed.',
  'predict/partner-wallet-balances': 'Same answer as steyble_wallet_balances.',
  'predict/azuro-games': 'Listing-only venue: no order path through Steyble.',
  'predict/azuro-sports': 'Listing-only venue.',
  'predict/azuro-leagues': 'Listing-only venue.',
  'predict/azuro-bet-order': 'Retired venue order path with no evidence path.',
  'predict/attention-markets': 'Listing-only; its bet action is retired.',
  'predict/place-attention-bet': 'Retired (410).',
  'predict/odds-api-sports': 'Listing-only venue; answers demo data when the upstream fails.',
  'predict/odds-api-games': 'Listing-only venue; answers demo data when the upstream fails.',
  'predict/odds-api-bet': 'Retired (410).',
  'predict/overtime-games': 'Listing-only venue; empty without a provider key.',
  'predict/limitless-markets': 'Listing-only venue: trading disabled since 2026-06-14.',
  'predict/limitless-market-detail': 'Listing-only venue.',
  'predict/limitless-user-profile': 'Listing-only venue.',
  'predict/limitless-place-order': 'Posts a signed order (moves funds).',
  'perps/placeOrder': 'Submits a signed order (moves funds).',
  'perps/meter': 'Metering authority: records volume and fees (a write).',
  'hlspot/placeOrder': 'Submits a signed order (moves funds).',
  'hlspot/meter': 'Metering authority (a write).',
  'hlstake/prices': 'Same Hyperliquid mids as steyble_perps_prices and steyble_hl_spot_prices.',
  'hlstake/meter': 'Metering authority (a write).',
  'hlstake/delegate': 'Submits a signed staking action (moves funds).',
  'hlvaults/meter': 'Metering authority (a write).',
  'hlvaults/transfer': 'Submits a signed vault transfer (moves funds).',
  'yield-xyz/actions/manage': 'The gateway schema drops the top-level action/passthrough fields Yield.xyz manage needs; fix the API first.',
  'tokenswap/execute': 'Lands a signed swap (moves funds).',
  'onramp/order': 'Opens a provider checkout order (a write); pending MCP write review.',
  'offramp/order': 'Opens a provider sell order (a write); pending MCP write review.',
  'wallet/investment-history': 'Needs the end user\'s wallet signature (EOA proof).',
  'wallet/pending-withdrawals': 'Needs the end user\'s wallet signature.',
  'wallet/prediction-orders': 'Needs the end user\'s wallet signature.',
  'wallet/history': 'Needs the end user\'s wallet signature.',
  'wallet/insert-investment-history': 'A write; needs the end user\'s signature.',
  'wallet/insert-pending-withdrawal': 'A write; needs the end user\'s signature.',
  'wallet/update-pending-withdrawal': 'A write; needs the end user\'s signature.',
  'wallet/delete-pending-withdrawal': 'A write; needs the end user\'s signature.',
  'wallet/cleanup-pending-withdrawals': 'A write; needs the end user\'s signature.',
  'wallet/partner-wallet-label': 'A write (labels).',
  'wallet/partner-wallet-label-delete': 'A write (labels).',
  'wallet/partner-custody-methods': 'Custody is deferred.',
  'wallet/partner-provision-wallet': 'Custody is deferred; provisions wallets (a write).',
  'dca/schedules': 'Needs the end user\'s session token; an API key alone gets 403.',
  'dca/executions': 'Needs the end user\'s session token.',
  'spend/orders': 'Needs the end user\'s session token and creates a payable order.',
  'payments/create': 'Creates a checkout session (a write); pending MCP write review.',
  'society/grant': 'A write; needs the user\'s wallet signature.',
};
