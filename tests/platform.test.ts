import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { ToolListChangedNotificationSchema } from '@modelcontextprotocol/sdk/types.js';
import { createServer } from '../servers/platform/index.js';
import { NOT_EXPOSED, NO_KEY_MESSAGE } from '../servers/platform/tools.js';
import { SERVICES, WEBHOOK_EVENTS } from '../shared/platformCatalog.js';
import { EXAMPLE_ARGS, W, NATIVE, USDC_ETH, COND, YIELD_ID, SOL_WALLET, CARD_NFT } from '../servers/platform/examples.js';
import { gatewayDir, inMonorepo, repoRoot } from './gateway.js';

process.env.STEYBLE_API_BASE = 'https://api.test/v1';
process.env.STEYBLE_ALLOW_CUSTOM_API_BASE = '1';
process.env.STEYBLE_MCP_AUDIT_SINK = 'file:/tmp/steyble-mcp-platform-test-audit.jsonl';

const fnRoot = gatewayDir ?? '';

interface Recorded {
  method: string;
  path: string;
  query: Record<string, string>;
  body: unknown;
  headers: Record<string, string>;
}

function fakeApi(respond: (r: Recorded) => { status?: number; body: unknown; headers?: Record<string, string> } = () => ({ body: { ok: true } })) {
  const calls: Recorded[] = [];
  const fetchImpl = async (input: string, init?: RequestInit) => {
    const url = new URL(input);
    const rec: Recorded = {
      method: init?.method ?? 'GET',
      path: url.pathname.replace(/^\/v1\//, ''),
      query: Object.fromEntries(url.searchParams.entries()),
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
      headers: { ...(init?.headers as Record<string, string>) },
    };
    calls.push(rec);
    const r = respond(rec);
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200, headers: r.headers });
  };
  return { calls, fetchImpl };
}

async function connect(opts: Parameters<typeof createServer>[1]) {
  const { server, tools } = createServer(repoRoot, opts);
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '0.0.0' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  return { client, tools };
}

function textOf(res: unknown): string {
  return ((res as { content: Array<{ text: string }> }).content[0]?.text) ?? '';
}

/** Gateway-side Zod schema each POST body must satisfy, as `module#export`; perps-family bodies get `action` merged in. */
type Case = { method: 'GET' | 'POST'; path: string; query?: Record<string, string>; body?: unknown; schema?: string; merge?: string };

const CASES: Record<string, Case> = {
  steyble_api_status: { method: 'GET', path: 'health' },
  steyble_fee_schedule: { method: 'GET', path: 'fee-schedule' },
  steyble_swap_tokens: { method: 'GET', path: 'swap/tokens', query: { chainId: '8453' } },
  steyble_swap_quote: { method: 'POST', path: 'swap/quote', schema: 'SwapQuoteSchema' },
  steyble_swap_spender: { method: 'GET', path: 'swap/spender', query: { chainId: '1' } },
  steyble_swap_approve_tx: { method: 'POST', path: 'swap/approve', schema: 'SwapApproveSchema' },
  steyble_swap_build_tx: { method: 'POST', path: 'swap/build', schema: 'SwapBuildSchema' },
  steyble_bridge_chains: { method: 'GET', path: 'bridge/chains' },
  steyble_bridge_tokens: { method: 'GET', path: 'bridge/tokens', query: { chainId: '1,8453' } },
  steyble_bridge_quote: { method: 'POST', path: 'bridge/quote', schema: 'BridgeQuoteSchema' },
  steyble_bridge_routes: { method: 'POST', path: 'bridge/route', schema: 'BridgeRouteSchema' },
  steyble_bridge_status: { method: 'GET', path: 'bridge/status', query: { txHash: COND } },
  steyble_bridge_step_tx: { method: 'POST', path: 'bridge/step', body: { id: 'step-1', type: 'lifi', tool: 'across' } },
  steyble_exchange_currencies: { method: 'POST', path: 'bridge/exchange-currencies', body: {} },
  steyble_exchange_pairs: { method: 'POST', path: 'bridge/exchange-pairs', body: { from: 'btc', to: 'eth' } },
  steyble_exchange_quote: { method: 'POST', path: 'bridge/exchange-quote', body: { from: 'btc', to: 'eth', amountFrom: '0.5' } },
  steyble_exchange_validate_address: { method: 'POST', path: 'bridge/exchange-validate-address', body: { currency: 'eth', address: W } },
  steyble_exchange_status: { method: 'POST', path: 'bridge/exchange-status', body: { id: 'abc123' } },
  steyble_predict_markets: { method: 'GET', path: 'predict/partner-markets', query: { live: 'true', limit: '5' } },
  steyble_predict_events: { method: 'GET', path: 'predict/polymarket-events', query: { limit: '3', sort: 'ending_soon' } },
  steyble_predict_market: { method: 'GET', path: 'predict/partner-market-detail', query: { conditionId: COND } },
  steyble_predict_quote: { method: 'GET', path: 'predict/polymarket-quote', query: { tokenId: '123', amount: '50', side: 'BUY' } },
  steyble_predict_price_history: { method: 'GET', path: 'predict/polymarket-prices-history', query: { tokenIds: '1,2', interval: '1w' } },
  steyble_predict_positions: { method: 'GET', path: 'predict/partner-positions', query: { user_wallet: W } },
  steyble_predict_orders: { method: 'GET', path: 'predict/partner-orders', query: { user_wallet: W } },
  steyble_predict_balances: { method: 'GET', path: 'predict/partner-balances', query: { user_wallet: W } },
  steyble_predict_trading_account: { method: 'GET', path: 'predict/partner-session', query: { user_wallet: W } },
  steyble_predict_parlay_markets: { method: 'GET', path: 'predict/partner-parlay-markets', query: { category: 'soccer', league: 'epl', limit: '6' } },
  steyble_predict_parlay_positions: { method: 'GET', path: 'predict/partner-parlay-positions', query: { user_wallet: W } },
  steyble_perps_markets: { method: 'POST', path: 'perps/markets', schema: 'PerpsBodySchema', merge: 'markets' },
  steyble_perps_hip3_markets: { method: 'POST', path: 'perps/hip3Markets', schema: 'PerpsBodySchema', merge: 'hip3Markets' },
  steyble_perps_prices: { method: 'POST', path: 'perps/prices', schema: 'PerpsBodySchema', merge: 'prices' },
  steyble_perps_quote: { method: 'POST', path: 'perps/quote', schema: 'PerpsBodySchema', merge: 'quote' },
  steyble_perps_account: { method: 'POST', path: 'perps/userState', schema: 'PerpsBodySchema', merge: 'userState' },
  steyble_perps_open_orders: { method: 'POST', path: 'perps/openOrders', schema: 'PerpsBodySchema', merge: 'openOrders' },
  steyble_perps_builder_approval: { method: 'POST', path: 'perps/checkBuilderApproval', schema: 'PerpsBodySchema', merge: 'checkBuilderApproval' },
  steyble_stake_stats: { method: 'GET', path: 'stake/stats', query: { chainId: '1' } },
  steyble_stake_protocols: { method: 'GET', path: 'stake/protocols', query: { chainId: '8453' } },
  steyble_stake_quote: { method: 'POST', path: 'stake/quote', schema: 'StakeQuoteSchema' },
  steyble_defi_quote: { method: 'POST', path: 'stake/defi-quote', schema: 'DeFiQuoteSchema' },
  steyble_yield_list: { method: 'GET', path: 'yield-xyz/yields', query: { network: 'ethereum', type: 'staking', limit: '20' } },
  steyble_yield_details: { method: 'GET', path: `yield-xyz/yields/${YIELD_ID}` },
  steyble_yield_validators: { method: 'GET', path: `yield-xyz/yields/${YIELD_ID}/validators` },
  steyble_yield_position: { method: 'POST', path: `yield-xyz/balances/${YIELD_ID}`, body: { address: W } },
  steyble_yield_transaction: { method: 'GET', path: 'yield-xyz/transactions/tx-1' },
  steyble_stake_build_tx: { method: 'POST', path: 'stake/build', schema: 'StakeBuildSchema' },
  steyble_defi_build_tx: { method: 'POST', path: 'stake/defi-build', schema: 'DeFiBuildSchema' },
  steyble_yield_enter_tx: { method: 'POST', path: 'yield-xyz/actions/enter', schema: 'YieldXyzActionSchema' },
  steyble_yield_exit_tx: { method: 'POST', path: 'yield-xyz/actions/exit', schema: 'YieldXyzActionSchema' },
  steyble_solana_swap_order_tx: {
    method: 'POST', path: 'tokenswap/order',
    body: { inputMint: 'So11111111111111111111111111111111111111112', outputMint: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', amount: '1000000000', taker: '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM' },
  },
  steyble_onramp_quote: {
    method: 'POST', path: 'onramp/quote',
    body: { fiatCurrency: 'EUR', fiatAmount: 200, cryptoSymbol: 'USDC', chainId: 8453, destinationAddress: W, paymentMethod: 'card', countryCode: 'DE' },
  },
  steyble_offramp_quote: {
    method: 'POST', path: 'offramp/quote',
    body: { cryptoSymbol: 'USDC', chainId: 8453, cryptoAmount: '250', payoutCurrency: 'EUR', payoutMethod: 'sepa', countryCode: 'DE' },
  },
  steyble_rates_quote: { method: 'GET', path: 'rates/quote', query: { from: 'USD', to: 'USDC', amount: '100' } },
  steyble_rates_currencies: { method: 'GET', path: 'rates/currencies' },
  steyble_wallet_balances: { method: 'GET', path: 'wallet/balances', query: { address: W, chains: '1,8453' } },
  steyble_portfolio_summary: { method: 'GET', path: 'portfolio/summary', query: { address: W } },
  steyble_portfolio_history: { method: 'GET', path: 'portfolio/history', query: { address: W, days: '7' } },
  steyble_portfolio_pnl: { method: 'GET', path: 'portfolio/pnl', query: { address: W } },
  steyble_hl_spot_markets: { method: 'POST', path: 'hlspot/markets', schema: 'HLSpotBodySchema', merge: 'markets' },
  steyble_hl_spot_prices: { method: 'POST', path: 'hlspot/prices', schema: 'HLSpotBodySchema', merge: 'prices' },
  steyble_hl_spot_quote: { method: 'POST', path: 'hlspot/quote', schema: 'HLSpotBodySchema', merge: 'quote' },
  steyble_hl_spot_balances: { method: 'POST', path: 'hlspot/spotState', schema: 'HLSpotBodySchema', merge: 'spotState' },
  steyble_hl_spot_open_orders: { method: 'POST', path: 'hlspot/openOrders', schema: 'HLSpotBodySchema', merge: 'openOrders' },
  steyble_hl_spot_builder_approval: { method: 'POST', path: 'hlspot/checkBuilderApproval', schema: 'HLSpotBodySchema', merge: 'checkBuilderApproval' },
  steyble_hl_stake_validators: { method: 'POST', path: 'hlstake/validators', schema: 'HLStakeBodySchema', merge: 'validators' },
  steyble_hl_stake_summary: { method: 'POST', path: 'hlstake/summary', schema: 'HLStakeBodySchema', merge: 'summary' },
  steyble_hl_stake_rewards: { method: 'POST', path: 'hlstake/rewards', schema: 'HLStakeBodySchema', merge: 'rewards' },
  steyble_hl_stake_quote: { method: 'POST', path: 'hlstake/quote', schema: 'HLStakeBodySchema', merge: 'quote' },
  steyble_hl_vaults: { method: 'POST', path: 'hlvaults/list', schema: 'HLVaultsBodySchema', merge: 'list' },
  steyble_hl_vault_details: { method: 'POST', path: 'hlvaults/details', schema: 'HLVaultsBodySchema', merge: 'details' },
  steyble_hl_vault_equities: { method: 'POST', path: 'hlvaults/equities', schema: 'HLVaultsBodySchema', merge: 'equities' },
  steyble_hl_vault_quote: { method: 'POST', path: 'hlvaults/quote', schema: 'HLVaultsBodySchema', merge: 'quote' },
  steyble_cardano_info: { method: 'GET', path: 'cardano/info' },
  steyble_cardano_pools: { method: 'GET', path: 'cardano/pools', query: { limit: '5' } },
  steyble_cardano_balance: { method: 'GET', path: 'cardano/balance', query: { address: 'addr1qx2fxv2umyhttkxyxp8x0dlpdt3k6cwng5pxj3jhsydzer3n0d3vllmyqwsx5wktcd8cc3sq835lu7drv2xwl2wywfgse35a3x' } },
  steyble_cardano_delegation: { method: 'GET', path: 'cardano/delegation', query: { address: 'stake1uyehkck0lajq8gr28t9uxnuvgcqrc6070x3k9r8048z8y5gh6ffgw' } },
  steyble_collectibles_config: { method: 'GET', path: 'collectibles/config' },
  steyble_collectibles_market: { method: 'GET', path: 'collectibles/market', query: { search: 'Charizard', sort: 'listedPriceAsc', maxPrice: '500', limit: '12' } },
  steyble_collectibles_card: { method: 'GET', path: 'collectibles/card', query: { nft: CARD_NFT } },
  steyble_collectibles_packs: { method: 'GET', path: 'collectibles/packs' },
  steyble_collectibles_portfolio: { method: 'GET', path: 'collectibles/portfolio', query: { wallet: SOL_WALLET } },
  steyble_collectibles_offers: { method: 'GET', path: 'collectibles/offers', query: { wallet: SOL_WALLET, side: 'seller' } },
  steyble_spend_catalog: { method: 'GET', path: 'spend/catalog', query: { country: 'US', q: 'amazon' } },
  steyble_spend_products: { method: 'GET', path: 'spend/products/Amazon%20US', query: { country: 'US' } },
  steyble_spend_quote: { method: 'POST', path: 'spend/quote', schema: 'spend:SpendQuoteSchema' },
  steyble_payment_session: { method: 'GET', path: 'payments/session/3f2b8c1e-4d5a-4b6c-9e7f-0a1b2c3d4e5f' },
  steyble_payment_sessions: { method: 'GET', path: 'payments/sessions', query: { limit: '5' } },
  steyble_society_profile: { method: 'GET', path: 'society/profile', query: { user_wallet: W.toLowerCase() } },
  steyble_society_leaderboard: { method: 'GET', path: 'society/leaderboard', query: { metric: 'xp' } },
  steyble_society_achievements: { method: 'GET', path: 'society/achievements', query: { user_wallet: W.toLowerCase() } },
  steyble_partner_earnings: { method: 'GET', path: 'wallet/partner-stats' },
  steyble_partner_wallets: { method: 'GET', path: 'wallet/partner-wallets', query: { limit: '10', sort: 'volume_desc' } },
  steyble_partner_wallet_stats: { method: 'GET', path: 'wallet/partner-wallet-stats', query: { wallet: W } },
};

test('platform: tools are read-only client tools with annotations, unique names, a contract case each', async () => {
  const api = fakeApi();
  const { client, tools } = await connect({ fetchImpl: api.fetchImpl, apiKey: 'b2b_test_x', toolsets: ['all'] });
  const listed = (await client.listTools()).tools;
  const names = listed.map((t) => t.name);
  assert.equal(new Set(names).size, names.length);
  for (const t of tools) {
    assert.equal(t.tool.classification.audience, 'client');
    assert.equal(t.tool.classification.mutation, 'read-only');
    assert.equal(t.tool.classification.environment, 'prod-safe');
    assert.ok(CASES[t.tool.name], `${t.tool.name} has no contract case`);
    assert.ok(EXAMPLE_ARGS[t.tool.name], `${t.tool.name} has no example`);
  }
  for (const t of listed) {
    assert.equal(t.annotations?.readOnlyHint, true, t.name);
    assert.equal(t.annotations?.destructiveHint, false, t.name);
    assert.ok(t.annotations?.title, t.name);
  }
  for (const t of tools.filter((x) => x.tool.name.endsWith('_tx'))) {
    assert.equal(t.toolset, 'tx');
    assert.equal(t.tool.classification.auditRequired, true);
    assert.match(t.tool.description, /UNSIGNED/);
  }
  assert.equal(listed.length, tools.length + 2);
  await client.close();
});

test('platform: every tool sends the request the gateway expects', async () => {
  const api = fakeApi();
  const { client } = await connect({ fetchImpl: api.fetchImpl, apiKey: 'b2b_test_x', toolsets: ['all'] });
  const schemas = inMonorepo
    ? { ...(await import(join(fnRoot, '_shared', 'schemas.ts'))), spend: await import(join(fnRoot, 'spend', 'schemas.ts')) }
    : null;

  for (const [name, c] of Object.entries(CASES)) {
    const before = api.calls.length;
    const res = await client.callTool({ name, arguments: EXAMPLE_ARGS[name] });
    assert.ok(!res.isError, `${name}: ${textOf(res)}`);
    assert.equal(api.calls.length, before + 1, `${name} made one request`);
    const req = api.calls[before];
    assert.equal(req.method, c.method, name);
    assert.equal(req.path, c.path, name);
    if (c.method === 'GET') assert.deepEqual(req.query, c.query ?? {}, name);
    if (c.body !== undefined) assert.deepEqual(req.body, c.body, name);
    if (name === 'steyble_api_status') assert.equal(req.headers['x-api-key'], undefined);
    else assert.equal(req.headers['x-api-key'], 'b2b_test_x', name);
    assert.equal(req.headers['x-client-type'], 'sdk');

    if (c.schema && schemas) {
      const [mod, exp] = c.schema.includes(':') ? c.schema.split(':') : ['', c.schema];
      const schema = (mod ? schemas[mod as 'spend'] : schemas)[exp as keyof typeof schemas];
      const body = c.merge ? { ...(req.body as object), action: c.merge } : req.body;
      const parsed = (schema as { safeParse: (b: unknown) => { success: boolean; error?: unknown } }).safeParse(body);
      assert.ok(parsed.success, `${name} body fails the gateway's ${c.schema}: ${JSON.stringify(parsed.error)}`);
    }
  }
  await client.close();
});

test('platform: tool inputs refuse what the API would refuse', async () => {
  const api = fakeApi();
  const { client } = await connect({ fetchImpl: api.fetchImpl, apiKey: 'b2b_test_x', toolsets: ['all'] });
  const bad: Array<[string, Record<string, unknown>]> = [
    ['steyble_swap_quote', { chainId: 1, fromToken: 'USDC', toToken: USDC_ETH, amount: '1' }],
    ['steyble_swap_quote', { chainId: 1, fromToken: NATIVE, toToken: USDC_ETH, amount: '1.5' }],
    ['steyble_yield_details', { yieldId: '../../admin' }],
    ['steyble_spend_products', { brandId: '' }],
    ['steyble_payment_session', { sessionId: 'not-a-uuid' }],
    ['steyble_predict_price_history', { tokenIds: Array.from({ length: 9 }, (_, i) => String(i)) }],
    ['steyble_predict_parlay_markets', { category: 'football' }],
    ['steyble_predict_parlay_markets', { limit: 31 }],
    ['steyble_collectibles_portfolio', { wallet: W }],
    ['steyble_collectibles_market', { sort: 'cheapest' }],
  ];
  for (const [name, args] of bad) {
    const res = await client.callTool({ name, arguments: args });
    assert.ok(res.isError, `${name} accepted ${JSON.stringify(args)}`);
  }
  assert.equal(api.calls.length, 0);
  for (const [name, args] of [['steyble_predict_quote', {}], ['steyble_predict_market', {}], ['steyble_wallet_balances', {}]] as const) {
    const res = await client.callTool({ name, arguments: args });
    assert.ok(res.isError, name);
  }
  assert.equal(api.calls.length, 0, 'missing either/or ids are refused before any request');
  await client.close();
});

test('platform: default selection is the 25-tool core; toolsets switch on at runtime with list_changed', async () => {
  const api = fakeApi();
  const { client, tools } = await connect({ fetchImpl: api.fetchImpl, apiKey: 'b2b_test_x', toolsets: [] });
  const core = (await client.listTools()).tools.map((t) => t.name);
  assert.equal(core.length, 25);
  for (const n of ['steyble_api_catalog', 'steyble_enable_toolsets', 'steyble_api_status', 'steyble_swap_quote', 'steyble_predict_quote', 'steyble_perps_quote', 'steyble_onramp_quote', 'steyble_wallet_balances']) {
    assert.ok(core.includes(n), n);
  }
  assert.ok(!core.some((n) => n.endsWith('_tx')), 'no transaction builders by default');

  let changed = 0;
  client.setNotificationHandler(ToolListChangedNotificationSchema, () => { changed++; });
  const res = await client.callTool({ name: 'steyble_enable_toolsets', arguments: { toolsets: ['tx'] } });
  const enabled = JSON.parse(textOf(res)).enabled as string[];
  assert.deepEqual(enabled.sort(), tools.filter((t) => t.toolset === 'tx').map((t) => t.tool.name).sort());
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(changed > 0, 'client was told the tool list changed');
  const after = (await client.listTools()).tools.map((t) => t.name);
  assert.equal(after.length, 25 + enabled.length);

  const all = await connect({ fetchImpl: api.fetchImpl, apiKey: 'b2b_test_x', toolsets: ['all'] });
  assert.equal((await all.client.listTools()).tools.length, tools.length + 2);
  const one = await connect({ fetchImpl: api.fetchImpl, apiKey: 'b2b_test_x', toolsets: ['cardano'] });
  const oneNames = (await one.client.listTools()).tools.map((t) => t.name);
  assert.ok(oneNames.includes('steyble_cardano_pools') && oneNames.includes('steyble_api_catalog'));
  assert.ok(!oneNames.includes('steyble_swap_quote'));
  await Promise.all([client.close(), all.client.close(), one.client.close()]);
});

test('platform: without a key, keyed tools explain how to get one and send nothing', async () => {
  const api = fakeApi(() => ({ body: { status: 'healthy' } }));
  const { client } = await connect({ fetchImpl: api.fetchImpl, apiKey: '', toolsets: [] });
  const quote = await client.callTool({ name: 'steyble_swap_quote', arguments: EXAMPLE_ARGS.steyble_swap_quote });
  assert.ok(quote.isError);
  assert.equal(textOf(quote), NO_KEY_MESSAGE);
  assert.match(NO_KEY_MESSAGE, /steyble\.com\/developers\/signup/);
  assert.equal(api.calls.length, 0);

  const status = await client.callTool({ name: 'steyble_api_status', arguments: {} });
  assert.ok(!status.isError);
  const catalog = JSON.parse(textOf(await client.callTool({ name: 'steyble_api_catalog', arguments: {} })));
  assert.equal(catalog.api.authentication.keySet, false);
  assert.equal(api.calls.length, 1, 'only the keyless health check reached the API');
  await client.close();
});

test('platform: API errors carry status, code and a next step', async () => {
  const api = fakeApi((r) =>
    r.path === 'swap/quote'
      ? { status: 429, body: { error: 'Too many requests', code: 'RATE_LIMITED' }, headers: { 'retry-after': '12', 'x-request-id': 'req-1' } }
      : { status: 401, body: { error: 'Invalid API key', code: 'INVALID_API_KEY' } },
  );
  const { client } = await connect({ fetchImpl: api.fetchImpl, apiKey: 'b2b_live_bad', toolsets: [] });
  const limited = JSON.parse(textOf(await client.callTool({ name: 'steyble_swap_quote', arguments: EXAMPLE_ARGS.steyble_swap_quote })));
  assert.equal(limited.status, 429);
  assert.equal(limited.code, 'RATE_LIMITED');
  assert.equal(limited.retryAfter, '12');
  assert.equal(limited.requestId, 'req-1');
  assert.match(limited.hint, /Retry-After/);
  const unauth = JSON.parse(textOf(await client.callTool({ name: 'steyble_fee_schedule', arguments: {} })));
  assert.equal(unauth.status, 401);
  assert.match(unauth.hint, /STEYBLE_API_KEY/);
  await client.close();
});

test('platform: market data keeps condition ids and prose through the whole pipeline, and is trimmed', async () => {
  const description = 'This market will resolve once all three sources call the race for the same candidate before the deadline.';
  const event = {
    id: '1', slug: 'e', title: 'Election', image: 'https://img/x.png', description, endDate: '2026-12-01',
    markets: [{ id: 'm1', question: 'Will A win?', conditionId: COND, clobTokenIds: '["1","2"]', outcomes: '["Yes","No"]', outcomePrices: '["0.6","0.4"]', description, icon: 'x', image: 'y', umaResolutionStatuses: '[]' }],
  };
  const api = fakeApi(() => ({ body: { success: true, events: [event], hasMore: false, _platform: { requestId: 'r' } } }));
  const { client } = await connect({ fetchImpl: api.fetchImpl, apiKey: 'b2b_test_x', toolsets: ['predict'] });
  const out = JSON.parse(textOf(await client.callTool({ name: 'steyble_predict_events', arguments: {} })));
  const m = out.events[0].markets[0];
  assert.equal(m.conditionId, COND);
  assert.equal(m.question, 'Will A win?');
  assert.equal(m.description, undefined, 'long per-market copy is dropped');
  assert.equal(out.events[0].image, undefined);
  assert.equal(out._platform.requestId, 'r');

  const tokens = Object.fromEntries(
    Array.from({ length: 300 }, (_, i) => [`0x${String(i).padStart(40, '0')}`, { address: `0x${String(i).padStart(40, '0')}`, symbol: i === 7 ? 'USDC' : `T${i}`, name: `Token ${i}`, decimals: 18, logoURI: 'https://x', tags: ['a'] }]),
  );
  const api2 = fakeApi(() => ({ body: { tokens } }));
  const s = await connect({ fetchImpl: api2.fetchImpl, apiKey: 'b2b_test_x', toolsets: [] });
  const found = JSON.parse(textOf(await s.client.callTool({ name: 'steyble_swap_tokens', arguments: { search: 'usdc' } })));
  assert.equal(found.total, 300);
  assert.equal(found.tokens[0].symbol, 'USDC');
  assert.equal(found.tokens[0].logoURI, undefined);
  const page = JSON.parse(textOf(await s.client.callTool({ name: 'steyble_swap_tokens', arguments: {} })));
  assert.equal(page.tokens.length, 25);
  await Promise.all([client.close(), s.client.close()]);
});

test('platform: every /v1 action of a live service is a tool or excluded with a reason', { skip: !inMonorepo && 'backend tree not present' }, () => {
  const src = readFileSync(join(fnRoot, '_shared', 'platform-types.ts'), 'utf8');
  const block = src.slice(src.indexOf('export const SERVICE_ACTIONS'));
  const body = block.slice(0, block.indexOf('\n};'));
  const actions = new Map<string, string[]>();
  for (const m of body.replace(/\/\/.*$/gm, '').matchAll(/(?:'([\w-]+)'|(\w+))\s*:\s*\[([^\]]*)\]/g)) {
    actions.set(m[1] ?? m[2], [...m[3].matchAll(/'([^']+)'/g)].map((x) => x[1]));
  }
  assert.ok(actions.size >= 28, `parsed ${actions.size} services`);
  assert.deepEqual([...actions.keys()].sort(), SERVICES.map((s) => s.id).sort(), 'the catalogue names every gateway service');

  const { tools } = createServer(repoRoot, { apiKey: 'x', toolsets: ['all'] });
  const covered = new Set(tools.flatMap((t) => t.endpoints));
  const live = new Set(SERVICES.filter((s) => s.status === 'live').map((s) => s.id));
  const missing: string[] = [];
  for (const [service, list] of actions) {
    if (!live.has(service)) continue;
    for (const a of list) if (!covered.has(`${service}/${a}`) && !NOT_EXPOSED[`${service}/${a}`]) missing.push(`${service}/${a}`);
  }
  assert.deepEqual(missing, [], 'add a tool or a NOT_EXPOSED reason');

  const meta = new Set(['health', 'fee-schedule']);
  for (const ep of [...covered, ...Object.keys(NOT_EXPOSED)]) {
    if (meta.has(ep)) continue;
    const [service, ...rest] = ep.split('/');
    assert.ok(live.has(service), `${ep} belongs to a service that is not live`);
    assert.ok(actions.get(service)?.includes(rest.join('/')), `${ep} is not a /v1 action`);
  }
  for (const s of SERVICES.filter((x) => x.status !== 'live')) {
    assert.ok(!tools.some((t) => t.endpoints.some((e) => e.startsWith(`${s.id}/`))), `${s.id} is ${s.status}`);
    assert.ok(s.statusNote, s.id);
  }
});

test('platform: webhook events match the gateway list', { skip: !inMonorepo && 'backend tree not present' }, () => {
  const src = readFileSync(join(fnRoot, '_shared', 'webhooks.ts'), 'utf8');
  const list = src.match(/PARTNER_WEBHOOK_EVENTS\s*=\s*\[([\s\S]*?)\]/)?.[1] ?? '';
  const events = [...list.replace(/\/\/.*$/gm, '').matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual([...WEBHOOK_EVENTS], events);
});

test('platform: a placeholder left in the key counts as no key', async () => {
  const { normalizeApiKey } = await import('../servers/platform/config.js');
  for (const raw of ['${STEYBLE_API_KEY}', '${STEYBLE_API_KEY:-}', 'YOUR_STEYBLE_API_KEY', 'b2b_test_your_key', '<your key>', '  ', undefined]) assert.equal(normalizeApiKey(raw), '', String(raw));
  assert.equal(normalizeApiKey(' b2b_test_abc '), 'b2b_test_abc');
});
