/**
 * Developer-portal facts that are not in the shared catalogue. Public information only: no secrets, no internal
 * endpoints, no tenant data. Service, action, URL and webhook facts come from `shared/platformCatalog.ts`, and
 * request shapes from the Platform tools (`servers/platform/describe.ts`), so the two servers cannot disagree.
 */

/**
 * Fields each POST body must carry, as the gateway's Zod schemas decide. `tests/developer.test.ts` re-derives each
 * list from those schemas where the gateway source is present.
 */
export const REQUIRED_FIELDS: Record<string, string[]> = {
  'swap/quote': ['chainId', 'fromToken', 'toToken', 'amount'],
  'swap/build': ['chainId', 'fromToken', 'toToken', 'amount', 'fromAddress', 'slippage'],
  'swap/approve': ['chainId', 'tokenAddress', 'amount'],
  'bridge/quote': ['fromChain', 'toChain', 'fromToken', 'toToken', 'fromAmount', 'fromAddress'],
  'bridge/route': ['fromChain', 'toChain', 'fromToken', 'toToken', 'fromAmount', 'fromAddress'],
  'stake/quote': ['amount', 'chainId'],
  'stake/build': ['amount', 'fromAddress', 'chainId'],
  'stake/defi-quote': ['chainId', 'action', 'protocol', 'assetAddress', 'assetSymbol', 'assetDecimals', 'amount'],
  'stake/defi-build': ['chainId', 'action', 'protocol', 'assetAddress', 'assetSymbol', 'assetDecimals', 'amount', 'fromAddress'],
  'yield-xyz/actions/enter': ['yieldId', 'address', 'arguments'],
  'yield-xyz/actions/exit': ['yieldId', 'address', 'arguments'],
  'perps/quote': ['symbol', 'size'],
  'hlspot/quote': ['symbol', 'size'],
  'hlstake/quote': ['amountUsd'],
  'hlvaults/quote': ['amountUsd'],
  'spend/quote': ['productId', 'denomination', 'payToken', 'payNetwork'],
};

/** Field names integrators reach for that the API does not read, and what it reads instead. */
export const FIELD_MISTAKES: Record<string, Record<string, string>> = {
  bridge: {
    fromChainId: 'fromChain',
    toChainId: 'toChain',
    amount: 'fromAmount (smallest units)',
    transactionHash: 'txHash',
  },
  swap: { from: 'fromToken (0x address)', to: 'toToken (0x address)', src: 'fromToken', dst: 'toToken', chain: 'chainId' },
  predict: { marketId: 'conditionId or tokenId', outcome: 'side (BUY/SELL) with the outcome\'s tokenId' },
  perps: { market: 'symbol', coin: 'symbol', amount: 'size (USD notional)' },
  hlspot: { market: 'symbol', coin: 'symbol', amount: 'size (USD notional)' },
  stake: { token: 'amount on chainId (Lido stakes ETH)', protocol: 'protocol is only read by defi-quote/defi-build' },
};

/** Units per service: the most common reason a correct-looking request is refused or mispriced. */
export const UNITS: Record<string, string> = {
  swap: 'amount is an integer string in the token\'s smallest unit (wei for ETH, 6 decimals for USDC). Tokens are 0x addresses; native ETH is 0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE.',
  bridge: 'fromAmount is in smallest units. Chains are numeric ids (Solana and Tron have LI.FI ids). exchange-* (Changelly) takes human amounts and lowercase tickers.',
  stake: 'amount is in wei. defi-* take the asset\'s decimals in assetDecimals and amount in smallest units.',
  'yield-xyz': 'arguments.amount is a human amount ("0.5").',
  perps: 'size is USD notional, a string.',
  hlspot: 'size is USD notional, a string.',
  hlstake: 'quote takes amountUsd.',
  hlvaults: 'quote takes amountUsd.',
  onramp: 'fiatAmount is a number in the fiat currency.',
  offramp: 'cryptoAmount is a human amount string.',
  predict: 'amount is USDC; prices are 0 to 1 per share.',
  tokenswap: 'amount is in the input mint\'s smallest unit (lamports for SOL).',
};
