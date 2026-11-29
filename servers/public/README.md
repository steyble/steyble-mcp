# @steyble/mcp-public: what Steyble is, for agents and the people asking them

Public facts about Steyble (services, pricing, FAQ, what is not offered) and general Web3 education. No API key,
no internal data, no secrets.

## Install

[![Add to Cursor](https://cursor.com/deeplink/mcp-install-dark.svg)](cursor://anysphere.cursor-deeplink/mcp/install?name=steyble-public&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsIkBzdGV5YmxlL21jcC1wdWJsaWNAMC4yIl19)

```json
{
  "mcpServers": {
    "steyble-public": { "command": "npx", "args": ["-y", "@steyble/mcp-public@0.2"] }
  }
}
```

## Tools (9)

| Tool | Description |
|---|---|
| `search_public_docs` | Search the FAQ (services, keys, pricing, custody, chains, agents, webhooks) and education topics |
| `get_public_api_docs` | The API overview: base URL, auth, live services, pricing, docs |
| `generate_wallet_integration_example` | Generic viem/wagmi wallet-connection example |
| `explain_mpc_concept` | MPC, threshold signing, key refresh, account abstraction, custody, unsigned transactions |
| `explain_policy_engine` | How a transaction policy engine works |
| `generate_testnet_example` | Public testnet example (Sepolia, Arbitrum Sepolia, Base Sepolia) |
| `validate_webhook_payload` | Checks a received Steyble webhook: envelope fields, known event type, signature header format |
| `get_changelog` | The MCP changelog |
| `get_status_page_summary` | Status summary (set `STEYBLE_STATUS_URL` to fetch live) |

## Optional environment

| Variable | Description |
|---|---|
| `STEYBLE_STATUS_URL` | JSON status endpoint for `get_status_page_summary` |

## Security and scope

- **Zero data access.** No API keys, no internal, client or admin data, no network calls except the optional
  status URL you configure.
- **Education only.** MPC, custody and policy explanations are for learning, not security, legal or financial
  advice. Steyble does not offer MPC custody or cards as products.
- Read-only, rate-limited and output-sanitized through the shared Steyble MCP security layer.

## License

MIT
