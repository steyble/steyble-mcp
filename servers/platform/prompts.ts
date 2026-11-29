import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { SIGNUP_URL } from '../../shared/platformCatalog.js';

function userPrompt(text: string) {
  return { messages: [{ role: 'user' as const, content: { type: 'text' as const, text } }] };
}

export function registerPlatformPrompts(server: McpServer) {
  server.registerPrompt(
    'steyble-quickstart',
    {
      title: 'Steyble quickstart',
      description: 'See what Steyble offers and make a first live quote.',
    },
    () =>
      userPrompt(
        'Call steyble_api_status and steyble_api_catalog. Summarise the live services in a short table (service, what it does, tools on now). ' +
          'If an API key is set, quote swapping 1 ETH to USDC on Base: find USDC with steyble_swap_tokens (chainId 8453), then steyble_swap_quote with ' +
          'amount "1000000000000000000", and show the output and the platform fee. ' +
          `If no key is set, explain that a sandbox key is free and immediate: sign up at ${SIGNUP_URL} and confirm the email.`,
      ),
  );

  server.registerPrompt(
    'steyble-best-route',
    {
      title: 'Best way to move a token',
      description: 'Compare a same-chain swap, a bridge and an exchange for moving value, with fees.',
      argsSchema: {
        from: z.string().describe('What the user has, e.g. "500 USDC on Arbitrum"'),
        to: z.string().describe('What they want, e.g. "SOL on Solana"'),
      },
    },
    ({ from, to }) =>
      userPrompt(
        `The user has ${from} and wants ${to}. Resolve token addresses (steyble_swap_tokens / steyble_bridge_tokens), convert the amount to smallest units, ` +
          'then get every applicable quote: steyble_swap_quote if same chain, steyble_bridge_quote (and steyble_bridge_routes for alternatives) if cross-chain, ' +
          'and steyble_exchange_quote if the exchange toolset is on. Compare received amount, total fees (platform fee separately), and time in one table, ' +
          'and recommend one. Do not build or sign anything.',
      ),
  );

  server.registerPrompt(
    'steyble-predict-research',
    {
      title: 'Prediction market research',
      description: 'Find Polymarket markets on a topic and price a position.',
      argsSchema: { topic: z.string().describe('e.g. "US election", "Bitcoin price", "Champions League"') },
    },
    ({ topic }) =>
      userPrompt(
        `Find open Polymarket markets about "${topic}" with steyble_predict_markets (page through if needed) and pick the 3 most liquid. ` +
          'For each, open steyble_predict_market, then price a $100 BUY of the leading outcome with steyble_predict_quote (its token_id). ' +
          'Show question, outcome prices, liquidity, shares for $100, markup and potential profit in a table. This is research, not advice.',
      ),
  );

  server.registerPrompt(
    'steyble-wallet-review',
    {
      title: 'Wallet review',
      description: 'Holdings, positions and idle balances that could earn yield, for one address.',
      argsSchema: { address: z.string().describe('EVM address (0x…)') },
    },
    ({ address }) =>
      userPrompt(
        `Review wallet ${address}: steyble_wallet_balances and steyble_portfolio_summary for holdings; steyble_perps_account and steyble_predict_positions for open positions. ` +
          'Then, for the largest idle stablecoin and ETH balances, find yields with steyble_yield_list and show the best 3 by reward rate with their lockup. ' +
          'Present totals first, then positions, then opportunities. Do not build transactions.',
      ),
  );

  server.registerPrompt(
    'steyble-integration-plan',
    {
      title: 'Plan a Steyble integration',
      description: 'Map a product idea to Steyble endpoints, with example requests, for a developer.',
      argsSchema: { idea: z.string().describe('What you are building, e.g. "a Telegram bot that lets users bet on football"') },
    },
    ({ idea }) =>
      userPrompt(
        `I am building: ${idea}. Using steyble_api_catalog, map each user step to Steyble endpoints (POST/GET https://api.steyble.com/v1/{service}/{action}, header x-api-key). ` +
          'For each step give the endpoint, the request body or query with realistic values and units, what to show the user, and who signs (the user\'s wallet; Steyble never holds keys). ' +
          'Call the relevant quote tools once to show real response fields. End with: sandbox key first (b2b_test_, fixture answers), webhooks to subscribe to, and what to test before going live.',
      ),
  );
}
