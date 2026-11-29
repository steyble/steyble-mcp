/**
 * Response shaping for the Platform tools. Upstream lists (1inch tokens, LI.FI chains, Polymarket events) run to
 * megabytes; an agent needs the identifiers and prices, within the output cap. Every shaper is tolerant: when the
 * answer is not the shape it expects, it returns the answer unchanged rather than an empty one.
 */

export type Json = Record<string, unknown>;

export const isObj = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Keep `keys` of an object; an object with none of them is returned whole. */
export function pick(o: unknown, keys: string[]): unknown {
  if (!isObj(o)) return o;
  const out: Json = {};
  for (const k of keys) if (o[k] !== undefined) out[k] = o[k];
  return Object.keys(out).length > 0 ? out : o;
}

function platformOf(d: unknown): Json {
  return isObj(d) && d._platform !== undefined ? { _platform: d._platform } : {};
}

function matches(item: unknown, search: string | undefined, fields: string[]): boolean {
  if (!search) return true;
  if (!isObj(item)) return false;
  const q = search.toLowerCase();
  return fields.some((f) => typeof item[f] === 'string' && (item[f] as string).toLowerCase().includes(q));
}

/** Exact symbol matches first, so "USDC" lists USDC before USDC.e. */
function rankBySymbol(items: unknown[], search: string | undefined): unknown[] {
  if (!search) return items;
  const q = search.toLowerCase();
  const exact = (i: unknown) => isObj(i) && typeof i.symbol === 'string' && i.symbol.toLowerCase() === q;
  return [...items.filter(exact), ...items.filter((i) => !exact(i))];
}

const TOKEN_FIELDS = ['address', 'symbol', 'name', 'decimals', 'chainId', 'priceUSD'];

/** 1inch `{ tokens: { [address]: token } }`. */
export function shapeSwapTokens(d: unknown, opts: { search?: string; limit: number }): unknown {
  if (!isObj(d) || !isObj(d.tokens)) return d;
  const all = Object.values(d.tokens).map((t) => pick(t, TOKEN_FIELDS));
  const hits = rankBySymbol(all.filter((t) => matches(t, opts.search, ['symbol', 'name', 'address'])), opts.search);
  return { total: all.length, matched: hits.length, tokens: hits.slice(0, opts.limit), ...platformOf(d) };
}

/** LI.FI `{ tokens: { [chainId]: token[] } }`. */
export function shapeBridgeTokens(d: unknown, opts: { search?: string; limit: number }): unknown {
  if (!isObj(d) || !isObj(d.tokens)) return d;
  const all = Object.values(d.tokens).flatMap((list) => (Array.isArray(list) ? list : [])).map((t) => pick(t, TOKEN_FIELDS));
  const hits = rankBySymbol(all.filter((t) => matches(t, opts.search, ['symbol', 'name', 'address'])), opts.search);
  return { total: all.length, matched: hits.length, tokens: hits.slice(0, opts.limit), ...platformOf(d) };
}

/** LI.FI `{ chains: chain[] }` with RPC lists and logos dropped. */
export function shapeBridgeChains(d: unknown): unknown {
  if (!isObj(d) || !Array.isArray(d.chains)) return d;
  const chains = d.chains.map((c) => {
    const base = pick(c, ['id', 'key', 'name', 'chainType', 'coin', 'mainnet']);
    if (isObj(c) && isObj(base) && isObj(c.nativeToken)) {
      return { ...base, nativeToken: pick(c.nativeToken, ['symbol', 'address', 'decimals']) };
    }
    return base;
  });
  return { count: chains.length, chains, ...platformOf(d) };
}

const MARKET_FIELDS = [
  'id', 'question', 'conditionId', 'slug', 'outcomes', 'outcomePrices', 'clobTokenIds', 'volume', 'liquidity',
  'endDate', 'bestBid', 'bestAsk', 'lastTradePrice', 'negRisk', 'active', 'closed', 'acceptingOrders',
];

/** Polymarket Gamma events, each with its markets, keeping what a quote or a chart needs. */
export function shapePredictEvents(d: unknown): unknown {
  if (!isObj(d) || !Array.isArray(d.events)) return d;
  const events = d.events.map((e) => {
    const base = pick(e, ['id', 'slug', 'title', 'endDate', 'volume', 'volume24hr', 'liquidity', 'negRisk', 'tags']);
    if (!isObj(e) || !isObj(base)) return base;
    const tags = Array.isArray(e.tags) ? e.tags.map((t) => pick(t, ['id', 'label', 'slug'])) : undefined;
    const markets = Array.isArray(e.markets) ? e.markets.map((m) => pick(m, MARKET_FIELDS)) : undefined;
    return { ...base, ...(tags ? { tags } : {}), ...(markets ? { markets } : {}) };
  });
  return { ...d, events };
}

/** Filter a list under `key` by symbol and cap it. */
export function shapeList(d: unknown, key: string, opts: { symbols?: string[]; limit?: number; field?: string }): unknown {
  if (!isObj(d) || !Array.isArray(d[key])) return d;
  const field = opts.field ?? 'symbol';
  const wanted = opts.symbols?.map((s) => s.toUpperCase());
  let list = d[key] as unknown[];
  if (wanted?.length) {
    list = list.filter((i) => isObj(i) && typeof i[field] === 'string' && wanted.includes((i[field] as string).toUpperCase()));
  }
  const total = (d[key] as unknown[]).length;
  return { ...d, [key]: opts.limit ? list.slice(0, opts.limit) : list, total, matched: list.length };
}

/** Hyperliquid `{ prices: { [coin]: mid } }`, optionally only some coins. */
export function shapePrices(d: unknown, symbols?: string[]): unknown {
  if (!isObj(d) || !isObj(d.prices) || !symbols?.length) return d;
  const wanted = new Set(symbols.map((s) => s.toUpperCase()));
  const prices: Json = {};
  for (const [k, v] of Object.entries(d.prices)) if (wanted.has(k.toUpperCase())) prices[k] = v;
  return { ...d, prices };
}

const YIELD_FIELDS = ['id', 'network', 'providerId', 'token', 'rewardRate', 'status', 'metadata', 'mechanics'];

/** Yield.xyz lists (`items`/`data` or a bare array): drop logos and long copy. */
export function shapeYields(d: unknown, limit: number): unknown {
  const slim = (y: unknown) => {
    const base = pick(y, YIELD_FIELDS);
    if (!isObj(base)) return base;
    const out: Json = { ...base };
    if (isObj(base.metadata)) out.metadata = pick(base.metadata, ['name', 'description', 'provider']);
    if (isObj(base.token)) out.token = pick(base.token, ['symbol', 'name', 'address', 'decimals', 'network']);
    if (isObj(base.rewardRate)) out.rewardRate = pick(base.rewardRate, ['total', 'rateType']);
    if (isObj(base.mechanics)) out.mechanics = pick(base.mechanics, ['type', 'lockupPeriod', 'cooldownPeriod', 'warmupPeriod', 'requiresValidatorSelection']);
    return out;
  };
  if (Array.isArray(d)) return d.slice(0, limit).map(slim);
  if (!isObj(d)) return d;
  for (const key of ['items', 'data']) {
    if (Array.isArray(d[key])) return { ...d, [key]: (d[key] as unknown[]).slice(0, limit).map(slim) };
  }
  return d;
}
