/**
 * The public facts about the Steyble Global API that every MCP server states: where it lives, how to get a key,
 * which services are live and which are not. One copy, so the Platform, Developer and Public servers cannot
 * disagree. Everything here ships in the public packages: hosts are on steyble.com only (`branded-url-gate`).
 */

export const API_BASE_URL = 'https://api.steyble.com/v1';
export const API_DOCS_URL = 'https://api.steyble.com/v1/docs';
export const API_SERVICES_URL = 'https://api.steyble.com/v1/services';
export const API_HEALTH_URL = 'https://api.steyble.com/v1/health';
export const DEVELOPER_DOCS_URL = 'https://steyble.com/developers/docs';
/** Self-serve sign-up: confirming the email issues a sandbox and a Free live key */
export const SIGNUP_URL = 'https://steyble.com/developers/signup';
/** Keys, usage against the package limits, upgrades; also the `upgrade` link in a package-limit 429. */
export const DASHBOARD_URL = 'https://steyble.com/developers/dashboard';
/** Packages, prices, limits and revenue shares, read live from the package table: never quote them here. */
export const PRICING_URL = 'https://steyble.com/developers#pricing';
/** The business form, for services a self-serve key does not cover, Enterprise and white label. */
export const CONTACT_URL = 'https://steyble.com/#business';
export const SUPPORT_EMAIL = 'support@steyble.com';

export const AUTH = {
  header: 'x-api-key',
  sandboxPrefix: 'b2b_test_',
  livePrefix: 'b2b_live_',
  howToGet: `Sign up at ${SIGNUP_URL} and confirm your email: you get a sandbox key (b2b_test_…, fixture answers, nothing charged) and a Free live key (b2b_live_…) at once, shown once. Manage keys at ${DASHBOARD_URL}.`,
  keyless: ['GET /v1/health', 'GET /v1/services', 'GET /v1/docs'],
} as const;

/** The per-tier limiter, as the live `/v1/docs` states it (read 2026-11-16). */
export const RATE_LIMITS = {
  starter: '60 req/min, 10K req/day',
  professional: '300 req/min, 100K req/day',
  enterprise: '2000 req/min, 10M req/day',
} as const;

/** 429 codes of the self-serve package limits; each body carries `upgrade`. */
export const PACKAGE_LIMIT_CODES: Record<string, string> = {
  PACKAGE_RATE_LIMIT_EXCEEDED: 'requests a minute, across services',
  MONTHLY_REQUEST_LIMIT_EXCEEDED: 'requests this UTC month',
  DAILY_QUOTE_LIMIT_EXCEEDED: 'swap and bridge quotes this UTC day',
  MONTHLY_WALLET_BALANCE_LIMIT_EXCEEDED: 'wallet balance calls this UTC month',
};

export const COMMERCIAL_MODEL =
  `Every self-serve account starts on the Free package: no setup or monthly fee, and the partner earns a share of ` +
  `the platform fee its users pay. Paid packages raise the limits and the partner's share; Enterprise is by ` +
  `contract. Current prices, limits and shares: ${PRICING_URL}. White label is scoped per business (${CONTACT_URL}).`;

export const RESPONSE_FORMAT = {
  success: 'The service answer, plus `_platform` { requestId, tenant, service, action, fee { feeUsd, feeRate, feeType, tenantShare, platformShare }, latencyMs, timestamp }. Sandbox answers add `_platform.sandbox: true`.',
  error: '{ error, code } with an HTTP status: 400 bad input (often with available_actions), 401 missing/invalid key, 403 service not enabled for the key (FORBIDDEN_SERVICE, KEY_MISCONFIGURED, FEATURE_DISABLED), 410 product disabled or action retired, 429 rate or package limit (Retry-After; package limits add code and upgrade), 451 region blocked.',
} as const;

export type ServiceStatus = 'live' | 'archived' | 'deferred';

export interface CatalogService {
  /** The `/v1/{service}` path segment. */
  id: string;
  title: string;
  summary: string;
  status: ServiceStatus;
  /** Why a service is not offered; required unless live. */
  statusNote?: string;
  /** Providers behind the service, as partners see them. */
  providers?: string;
  /** In a self-serve key's `allowed_services` (`b2b_api_public_services()`); the rest are enabled on request. */
  selfServe?: true;
}

export const SERVICES: CatalogService[] = [
  { id: 'swap', selfServe: true, title: 'Token swap', status: 'live', providers: '1inch', summary: 'Same-chain EVM token swaps: token lists, quotes with the platform fee shown, unsigned swap and approval transactions.' },
  { id: 'bridge', selfServe: true, title: 'Bridge and cross-chain exchange', status: 'live', providers: 'LI.FI, Changelly', summary: 'Cross-chain transfers across EVM, Solana and Tron (LI.FI routes, status tracking) and crypto-to-crypto exchange quotes (exchange-*).' },
  { id: 'predict', selfServe: true, title: 'Prediction markets', status: 'live', providers: 'Polymarket', summary: 'Polymarket markets, quotes with the markup shown, price history, and an end user\'s orders, positions and trading balances. Orders are signed by the user and posted to Polymarket directly.' },
  { id: 'perps', selfServe: true, title: 'Perpetual futures', status: 'live', providers: 'Hyperliquid', summary: 'Hyperliquid perpetual markets (including HIP-3), mid prices, fee quotes, and any account\'s positions and open orders.' },
  { id: 'stake', selfServe: true, title: 'Staking and DeFi', status: 'live', providers: 'Lido, Aave, Compound', summary: 'Lido liquid staking on Ethereum and Aave/Compound lend, borrow, withdraw and repay: stats, quotes and unsigned transactions.' },
  { id: 'yield-xyz', title: 'Yield aggregator', status: 'live', providers: 'Yield.xyz', summary: 'Staking, lending and vault yields across 70+ networks: discovery, details, positions, and unsigned enter/exit/manage transactions.' },
  { id: 'onramp', selfServe: true, title: 'Buy crypto (on-ramp)', status: 'live', providers: 'Changelly, Meld', summary: 'Fiat-to-crypto quotes across providers by country and payment method; an order opens the provider\'s hosted checkout.' },
  { id: 'offramp', selfServe: true, title: 'Sell crypto (off-ramp)', status: 'live', providers: 'Changelly, Meld', summary: 'Crypto-to-fiat quotes by payout method and country; an order opens the provider\'s hosted sell flow.' },
  { id: 'rates', title: 'Fiat rates', status: 'live', summary: 'What an amount of USD, EUR or GBP buys in USDC, USDT or ADA, with source and expiry.' },
  { id: 'wallet', selfServe: true, title: 'Wallet data', status: 'live', summary: 'Live balances for any EVM, Tron or Solana address, and the partner\'s own wallet analytics (who connected, volume, fees, earnings).' },
  { id: 'portfolio', title: 'Portfolio', status: 'live', summary: 'Valued holdings, value history and FIFO profit and loss for an EVM address.' },
  { id: 'hlspot', title: 'Hyperliquid spot', status: 'live', providers: 'Hyperliquid', summary: 'Hyperliquid spot markets, prices, fee quotes and any account\'s spot balances and open orders.' },
  { id: 'hlstake', title: 'Hyperliquid staking', status: 'live', providers: 'Hyperliquid', summary: 'HYPE validators with APR and commission, an account\'s delegations and rewards, and fee quotes.' },
  { id: 'hlvaults', title: 'Hyperliquid vaults', status: 'live', providers: 'Hyperliquid', summary: 'Hyperliquid vaults by TVL and APR, vault details, an account\'s vault equity, and fee quotes.' },
  { id: 'tokenswap', title: 'Solana token swap', status: 'live', providers: 'Jupiter', summary: 'Solana SPL swaps: an unsigned Jupiter Ultra order the user signs (one side must be SOL, USDC or USDT).' },
  { id: 'cardano', title: 'Cardano data', status: 'live', providers: 'Koios', summary: 'Cardano chain tip and epoch, stake pools ranked by stake, and an address\'s ADA balance and delegation.' },
  { id: 'collectibles', title: 'Collectibles (graded trading cards)', status: 'live', providers: 'Collector Crypt', summary: 'Graded trading cards on Solana, priced in USDC: the marketplace, one card with its offers, mystery packs, and a wallet\'s cards and offers. Read-only: buying, selling and packs run in the end user\'s own wallet.' },
  { id: 'spend', title: 'Spend (gift cards, top-ups, eSIM)', status: 'live', providers: 'Cryptorefills', summary: 'Gift card, mobile top-up and eSIM catalogue by country, products and crypto price quotes.' },
  { id: 'payments', title: 'Crypto payments', status: 'live', summary: 'Merchant checkout sessions in USDC/USDT on Base, Polygon and Arbitrum, with a hosted checkout page.' },
  { id: 'society', title: 'Steyble Society (rewards)', status: 'live', summary: 'Rewards profiles, leaderboards and achievements for the partner\'s own users.' },
  { id: 'dca', title: 'Recurring buys (DCA)', status: 'live', summary: 'Recurring buy schedules. Every call needs the end user\'s own session token, so an API key alone cannot use it.' },
  { id: 'nft', title: 'NFT holdings', status: 'archived', statusNote: 'Archived product (ARCHIVED_FEATURES).', summary: 'NFTs held by an EVM address.' },
  { id: 'trading', title: 'Exchange trading (OKX)', status: 'archived', statusNote: 'Archived product: answers 410 while ENABLE_TRADING is off.', summary: 'Centralised exchange trading.' },
  { id: 'vpn', title: 'VPN', status: 'archived', statusNote: 'Archived product: answers 410 while ENABLE_VPN is off.', summary: 'VPN accounts.' },
  { id: 'p2p', title: 'P2P trading', status: 'archived', statusNote: 'Archived product: answers 410 while ENABLE_P2P is off.', summary: 'Peer-to-peer trading.' },
  { id: 'equities', title: 'Tokenised equities', status: 'archived', statusNote: 'Archived product: answers 410 while ENABLE_EQUITIES is off; no provider credentials are set.', summary: 'Tokenised stocks.' },
  { id: 'ostium', title: 'Ostium perps', status: 'archived', statusNote: 'Archived product (2026-11-05).', summary: 'Ostium leveraged trading.' },
  { id: 'cards', title: 'Crypto cards', status: 'deferred', statusNote: 'Deferred: not in the offer and switched off (ENABLE_CRYPTO_CARDS).', summary: 'Crypto debit cards.' },
  { id: 'custody', title: 'MPC custody', status: 'deferred', statusNote: 'Deferred: MPC custody is not offered as a product.', summary: 'MPC wallet custody.' },
];

export const LIVE_SERVICES = SERVICES.filter((s) => s.status === 'live');
/** What a new self-serve key may call; every other live service needs a request through CONTACT_URL. */
export const SELF_SERVE_SERVICES = SERVICES.filter((s) => s.selfServe).map((s) => s.id);

/** Events a partner can subscribe to, as the gateway lists them. */
export const WEBHOOK_EVENTS = [
  'order.placed', 'order.filled', 'order.failed', 'order.settled', 'order.cancelled',
  'kyc.started', 'kyc.approved', 'kyc.rejected', 'kyc.review',
  'sanctions.flagged', 'sanctions.cleared',
  'user.created', 'user.updated', 'user.deleted',
  'payment.created', 'payment.succeeded', 'payment.failed',
  'payout.queued', 'payout.sent', 'payout.failed',
  'card.issued', 'card.frozen', 'card.topped_up', 'card.topup_failed',
  'travel_rule.collected', 'travel_rule.approved', 'travel_rule.rejected',
  'onramp.purchase.created', 'onramp.purchase.completed', 'onramp.purchase.failed',
  'offramp.sale.created', 'offramp.sale.completed', 'offramp.sale.failed',
  'swap.completed', 'swap.failed',
  'bridge.completed', 'bridge.failed',
  'stake.completed', 'stake.failed',
  'perps.completed', 'perps.failed',
  'payment.confirmed', 'payment.expired', 'payment.settled',
] as const;

export const WEBHOOK_SIGNATURE = {
  header: 'X-Webhook-Signature',
  format: 'sha256=<hex HMAC-SHA256 of the raw request body, keyed with the webhook secret>',
} as const;

/** The fields of the signed webhook body. */
export const WEBHOOK_ENVELOPE_FIELDS = ['event_type', 'tenant_id', 'data', 'timestamp'] as const;

export const WEBHOOK_HEADERS: Record<string, string> = {
  'X-Webhook-Signature': WEBHOOK_SIGNATURE.format,
  'X-Webhook-Event': 'The event type, as in the body.',
  'X-Webhook-Event-Id': 'The same on every attempt of one event: dedupe on it, delivery is at least once.',
  'X-Webhook-Timestamp': 'The attempt time; the signed body keeps the original timestamp.',
  'X-Webhook-Attempt': '1 to 6. Retries come after about 1 min, 15 min, 1 h, 3 h and 12 h, then the event is dead-lettered.',
  'User-Agent': 'Steyble-Webhooks/1.0 (+https://api.steyble.com/v1/docs). An identification aid, not a credential: there is no fixed source IP to allow-list.',
};

export const WEBHOOK_REGISTRATION = {
  register: 'POST /v1/webhooks with the API key and { url, events }. An empty events list subscribes to every event. The signing secret is shown once, in the answer.',
  manage: 'GET /v1/webhooks lists your hooks; DELETE /v1/webhooks/{id} removes one.',
  sandboxReplay: 'POST /v1/webhooks/replay with a b2b_test_ key sends a mock event of any type to your hooks.',
  url: 'A public https URL; private, loopback and link-local destinations are refused at registration and again at delivery.',
} as const;

/** What each event family reports; the `data` object carries the record the event is about. */
export const WEBHOOK_FAMILIES: Record<string, string> = {
  order: 'A trade or purchase your user placed through the API: placed, filled, failed, settled, cancelled.',
  kyc: 'Your user\'s identity check: started, approved, rejected, or sent to manual review.',
  sanctions: 'A sanctions screening hit on your user or counterparty, and its clearance.',
  user: 'An end-user record created, updated or deleted (erasure requests included).',
  payment: 'Merchant checkout sessions (payments service): created, succeeded, failed, confirmed on-chain, expired, settled to your wallet.',
  payout: 'A payout to you or your user: queued, sent, failed.',
  card: 'Card lifecycle events. Cards are not offered today, so these do not fire.',
  travel_rule: 'Travel Rule originator/beneficiary data: collected, approved, rejected.',
  onramp: 'A fiat-to-crypto purchase: created, completed, failed.',
  offramp: 'A crypto-to-fiat sale: created, completed, failed.',
  swap: 'A swap recorded for your tenant completed or failed.',
  bridge: 'A cross-chain transfer recorded for your tenant completed or failed.',
  stake: 'A staking or DeFi action recorded for your tenant completed or failed.',
  perps: 'A perpetuals action recorded for your tenant completed or failed.',
};
