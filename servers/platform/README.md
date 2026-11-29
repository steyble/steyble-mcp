# @steyble/mcp-server: the Steyble Global API for AI agents

Twenty-one crypto services behind one key, as MCP tools any client can call (Cursor, Claude, VS Code, Windsurf,
Cline): token swaps (1inch), bridges (LI.FI) and crypto exchange (Changelly), Polymarket prediction markets and
parlays, Hyperliquid perps, spot, staking and vaults, Lido, Aave, Compound and Yield.xyz, fiat on/off-ramp quotes, fiat
rates, wallet balances and portfolio PnL (EVM, Tron, Solana), Solana swaps (Jupiter), Cardano data, graded trading
cards (Collector Crypt), gift cards and eSIMs, stablecoin checkout sessions, rewards, and your own partner analytics.

> **Read-only by design.** Tools return data, quotes and **unsigned** transactions. Nothing is signed, sent or
> moved; the user's own wallet signs. Every tool runs through the shared Steyble MCP security layer: classified,
> rate-limited, output-sanitized and audited.

## Install

[![Add to Cursor](https://cursor.com/deeplink/mcp-install-dark.svg)](cursor://anysphere.cursor-deeplink/mcp/install?name=steyble&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsIkBzdGV5YmxlL21jcC1zZXJ2ZXJAMiJdLCJlbnYiOnsiU1RFWUJMRV9BUElfS0VZIjoiIn19)

Then put your key in `STEYBLE_API_KEY` in Cursor's MCP settings. Or configure any client by hand:

```json
{
  "mcpServers": {
    "steyble": {
      "command": "npx",
      "args": ["-y", "@steyble/mcp-server@2"],
      "env": { "STEYBLE_API_KEY": "b2b_test_..." }
    }
  }
}
```

Claude Code: `claude mcp add steyble -e STEYBLE_API_KEY=b2b_test_... -- npx -y @steyble/mcp-server@2`

**No key yet?** It still starts: `steyble_api_status` and `steyble_api_catalog` work, and every other tool answers
with how to get a key. Keys are self-serve: sign up at https://steyble.com/developers/signup, confirm the email, and
you get a sandbox key (`b2b_test_…`, fixture answers, nothing charged) and a Free live key (`b2b_live_…`) at once.
They cover wallet, swap, bridge, predict, perps, stake, onramp and offramp, which is every core tool; other services
are enabled on request. Keys, usage and upgrades: https://steyble.com/developers/dashboard. Packages and revenue
share: https://steyble.com/developers#pricing.

## Tools

The server starts with **25 core tools** (bold below), small enough to sit next to other servers under Cursor's
40-tool warning. Everything else is in toolsets:

- set `STEYBLE_MCP_TOOLSETS` to toolset names (`core,tx,hyperliquid`) or `all` (95 tools), or
- let the agent call `steyble_enable_toolsets` mid-session (the client is told the tool list changed).

`steyble_api_catalog` (no key) lists every service, the tools that cover it, which toolsets are on, auth, limits
and fees. `steyble_enable_toolsets` and `steyble_api_catalog` are always on.

| Toolset | Tools (core in bold) |
|---|---|
| `discovery`: API status, the service catalogue, your fee schedule, and switching toolsets on. Always on. | **`steyble_api_status`**, **`steyble_fee_schedule`** |
| `swap`: EVM token swaps (1inch): tokens and quotes. | **`steyble_swap_tokens`**, **`steyble_swap_quote`** |
| `bridge`: Cross-chain transfers (LI.FI): chains, tokens, quotes, routes, status. | **`steyble_bridge_chains`**, **`steyble_bridge_tokens`**, **`steyble_bridge_quote`**, `steyble_bridge_routes`, **`steyble_bridge_status`** |
| `exchange`: Crypto-to-crypto exchange (Changelly): currencies, pairs, quotes, address checks, order status. | `steyble_exchange_currencies`, `steyble_exchange_pairs`, `steyble_exchange_quote`, `steyble_exchange_validate_address`, `steyble_exchange_status` |
| `predict`: Polymarket prediction markets: markets, events, quotes, price history, parlay markets, a user's positions, parlays, orders and balances. | **`steyble_predict_markets`**, **`steyble_predict_events`**, **`steyble_predict_market`**, **`steyble_predict_quote`**, `steyble_predict_price_history`, **`steyble_predict_positions`**, `steyble_predict_orders`, `steyble_predict_balances`, `steyble_predict_trading_account`, `steyble_predict_parlay_markets`, `steyble_predict_parlay_positions` |
| `perps`: Hyperliquid perpetuals: markets, HIP-3 markets, prices, fee quotes, an account's positions and orders. | **`steyble_perps_markets`**, `steyble_perps_hip3_markets`, **`steyble_perps_prices`**, **`steyble_perps_quote`**, **`steyble_perps_account`**, `steyble_perps_open_orders`, `steyble_perps_builder_approval` |
| `earn`: Staking and yield: Lido stats and quotes, Aave/Compound quotes, Yield.xyz discovery, details and positions. | **`steyble_stake_stats`**, `steyble_stake_protocols`, **`steyble_stake_quote`**, **`steyble_defi_quote`**, `steyble_yield_list`, `steyble_yield_details`, `steyble_yield_validators`, `steyble_yield_position`, `steyble_yield_transaction` |
| `ramps`: Buy and sell crypto for fiat: on-ramp and off-ramp quotes across providers, fiat rates. | **`steyble_onramp_quote`**, **`steyble_offramp_quote`**, `steyble_rates_quote`, `steyble_rates_currencies` |
| `wallet`: Balances for any EVM, Tron or Solana address; portfolio value, history and P&L. | **`steyble_wallet_balances`**, `steyble_portfolio_summary`, `steyble_portfolio_history`, `steyble_portfolio_pnl` |
| `hyperliquid`: Hyperliquid spot, HYPE staking and vaults: markets, validators, vaults, an account's balances, fee quotes. | `steyble_hl_spot_markets`, `steyble_hl_spot_prices`, `steyble_hl_spot_quote`, `steyble_hl_spot_balances`, `steyble_hl_spot_open_orders`, `steyble_hl_spot_builder_approval`, `steyble_hl_stake_validators`, `steyble_hl_stake_summary`, `steyble_hl_stake_rewards`, `steyble_hl_stake_quote`, `steyble_hl_vaults`, `steyble_hl_vault_details`, `steyble_hl_vault_equities`, `steyble_hl_vault_quote` |
| `cardano`: Cardano chain info, stake pools, an address's balance and delegation. | `steyble_cardano_info`, `steyble_cardano_pools`, `steyble_cardano_balance`, `steyble_cardano_delegation` |
| `collectibles`: Graded trading cards on Solana (Collector Crypt): marketplace, card detail and offers, mystery packs, a wallet's cards and offers, fees. | `steyble_collectibles_config`, `steyble_collectibles_market`, `steyble_collectibles_card`, `steyble_collectibles_packs`, `steyble_collectibles_portfolio`, `steyble_collectibles_offers` |
| `spend`: Gift cards, mobile top-ups and eSIMs: catalogue, products, crypto price quotes. | `steyble_spend_catalog`, `steyble_spend_products`, `steyble_spend_quote` |
| `payments`: Crypto checkout: your merchant payment sessions and their status. | `steyble_payment_session`, `steyble_payment_sessions` |
| `society`: Steyble Society rewards: your users' profiles, achievements and leaderboards. | `steyble_society_profile`, `steyble_society_leaderboard`, `steyble_society_achievements` |
| `partner`: Your own integration: earnings, connected wallets, per-wallet volume and fees. | `steyble_partner_earnings`, `steyble_partner_wallets`, `steyble_partner_wallet_stats` |
| `tx`: Unsigned transaction builders (swap, approve, bridge step, stake, DeFi, Yield.xyz, Solana swap). The user signs with their own wallet; nothing is signed or sent here. | `steyble_swap_spender`, `steyble_swap_approve_tx`, `steyble_swap_build_tx`, `steyble_bridge_step_tx`, `steyble_stake_build_tx`, `steyble_defi_build_tx`, `steyble_yield_enter_tx`, `steyble_yield_exit_tx`, `steyble_solana_swap_order_tx` |

Actions the API has that are not tools (orders, writes, anything that needs the end user's signature or session)
are listed in `steyble_api_catalog` under `actionsNotExposed`, each with its reason.

### Units

| Service | Amount | Tokens |
|---|---|---|
| swap, bridge, Lido stake | integer string in smallest units (`"1000000000000000000"` = 1 ETH) | 0x addresses; native ETH `0xEeee…EEeE` |
| exchange (Changelly) | human amount (`"0.5"`) | lowercase tickers |
| perps, Hyperliquid spot | `size` = USD notional | symbol (`BTC`) |
| Yield.xyz enter/exit | human amount | `yieldId` from `steyble_yield_list` |

## Resources and prompts

| Resource | |
|---|---|
| `steyble://services` | Every service, its status and its tools |
| `steyble://docs/platform-api` | Quickstart: auth, response format, curl examples |

| Prompt | |
|---|---|
| `steyble-quickstart` | Check the API, read the catalogue, make a first quote |
| `steyble-best-route` | Compare swap, bridge and exchange routes between two assets |
| `steyble-predict-research` | Research a Polymarket topic: markets, prices, history |
| `steyble-wallet-review` | Balances, portfolio and positions for an address |
| `steyble-integration-plan` | Plan which services and calls a product idea needs |

## Environment variables

| Variable | Required | Description |
|---|---|---|
| `STEYBLE_API_KEY` | no | `b2b_test_…` or `b2b_live_…`, an access key (never a service or admin key). Without it only discovery works. |
| `STEYBLE_MCP_TOOLSETS` | no | Toolsets at start-up: `core` (default), `all`, or names. |
| `STEYBLE_API_BASE` | no | API root, default `https://api.steyble.com/v1`. Only `https://api.steyble.com` is accepted; any other value is ignored with a warning unless `STEYBLE_ALLOW_CUSTOM_API_BASE=1`. |
| `STEYBLE_ALLOW_CUSTOM_API_BASE` | no | `1` lets `STEYBLE_API_BASE` name another host (for a local or test gateway). Your key is then sent there, and a warning at start-up names the host. Plain `http` is accepted only to a loopback host. |
| `STEYBLE_MCP_ENV` | no | `dev` (default) / `staging` / `prod`, for classification and audit. |
| `STEYBLE_MCP_IDENTITY` | no | Audit identity, default `platform-client`. |
| `PORT` | no | HTTP port for `--http` (default 3100). |
| `STEYBLE_MCP_HTTP_HOST` | no | Address `--http` binds to, default `127.0.0.1`. Any address other than `127.0.0.1`, `::1` or `localhost` needs `STEYBLE_MCP_HTTP_TOKEN`, or the server refuses to start. |
| `STEYBLE_MCP_HTTP_TOKEN` | no | Bearer token required on `/mcp` (`Authorization: Bearer <token>`). Required off loopback. |
| `STEYBLE_MCP_HTTP_ORIGINS` | no | Comma-separated browser Origins allowed on `/mcp`. Empty: only loopback (or the bound address) in the `Host` header. |

### From source

```bash
cd mcp && npm install && npm run build
STEYBLE_API_KEY=b2b_test_... node dist/servers/platform/server.js          # stdio
STEYBLE_API_KEY=b2b_test_... node dist/servers/platform/server.js --http   # Streamable HTTP on 127.0.0.1:3100
```

`--http` listens on `127.0.0.1` only. To serve other machines, set `STEYBLE_MCP_HTTP_HOST` (for example `0.0.0.0`)
and `STEYBLE_MCP_HTTP_TOKEN`; without the token the server refuses to start, because every caller of `/mcp` uses
your API key. The token is compared in constant time. The `Host` and `Origin` checks stay on as a second layer, but
both headers come from the client, so the token is what protects an exposed server.

The HTTP transport is stateless and shares one server between callers, so `steyble_enable_toolsets` changes the
tool list for every caller. On HTTP, choose toolsets with `STEYBLE_MCP_TOOLSETS` instead.

## Upgrading from 1.x

2.0 renames and removes tools, so update any prompt or config that names them:

- `steyble_yield_enter` / `steyble_yield_exit` are `steyble_yield_enter_tx` / `steyble_yield_exit_tx` (toolset `tx`);
  `steyble_yield_balances` is `steyble_yield_position`.
- `steyble_trading_*` are gone: the trading product is archived and answers 410. `steyble_predict_stats` is gone:
  `predict/platform-stats` is operator-only.
- Swap, bridge, stake, predict and perps inputs now match the API (addresses and smallest units; `fromChain`,
  `fromAmount`, `txHash`; `tokenId`/`conditionId`). The 1.x inputs were mostly ignored by the API.

## Security and scope

- **Read-only by design.** No tool signs, broadcasts or executes a transaction. `_tx` tools return unsigned
  payloads for the user or their wallet to review and sign.
- **Your key stays local.** It goes only to `api.steyble.com` over HTTPS (`x-api-key`) and is never logged; another
  host in `STEYBLE_API_BASE` is ignored unless you also set `STEYBLE_ALLOW_CUSTOM_API_BASE=1`, and then the server
  says at start-up where the key goes. Tool output passes a secret-scrubbing sanitizer before it reaches the model.
- **HTTP is local by default.** `--http` binds to `127.0.0.1` and will not start on another address without a bearer
  token.
- **Least privilege.** Use an API access key (`b2b_test_` / `b2b_live_`), never an admin or service key.
- **Rate-limited and audited.** Every call is classified, rate-limited, and recorded with a hash of its arguments,
  never the arguments.
- **Not financial advice.** Quotes, markets and yields are information. Check amounts, addresses and chains before
  signing anything.

## License

MIT
