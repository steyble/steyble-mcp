# Steyble MCP: crypto infrastructure for AI agents

[Steyble](https://steyble.com) puts 21 crypto services behind one API key, and these
[Model Context Protocol](https://modelcontextprotocol.io) servers hand them to any agent: token swaps (1inch),
bridges (LI.FI, Changelly), Polymarket prediction markets, Hyperliquid perps, spot, staking and vaults, Lido, Aave,
Compound and Yield.xyz yields, fiat on/off-ramp quotes, wallet balances and portfolio PnL (EVM, Solana, Tron,
Cardano), Solana swaps (Jupiter), graded trading cards (Collector Crypt), gift cards and eSIMs, and stablecoin
checkout.

Everything is read-only. Quotes and data come back as they are; transactions come back **unsigned** for the user's
own wallet to sign. No tool signs, sends, or moves funds.

| Package | What it does | Tools | Key |
|---|---|---|---|
| [`@steyble/mcp-server`](servers/platform/README.md) | Calls the Steyble API: quotes, markets, balances, unsigned transactions | 25 by default, 95 with every toolset | optional: discovery works without one |
| [`@steyble/mcp-developer`](servers/developer/README.md) | Working curl/TypeScript/Python for every action, request validation, webhook verification code | 7 | no |
| [`@steyble/mcp-public`](servers/public/README.md) | What Steyble offers, pricing, FAQ, Web3 and custody education | 9 | no |

## Install

**Cursor**: [Add Steyble](cursor://anysphere.cursor-deeplink/mcp/install?name=steyble&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsIkBzdGV5YmxlL21jcC1zZXJ2ZXJAMiJdLCJlbnYiOnsiU1RFWUJMRV9BUElfS0VZIjoiIn19) ·
[Add Steyble Developer](cursor://anysphere.cursor-deeplink/mcp/install?name=steyble-developer&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsIkBzdGV5YmxlL21jcC1kZXZlbG9wZXJAMC4yIl19) ·
[Add Steyble Public](cursor://anysphere.cursor-deeplink/mcp/install?name=steyble-public&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsIkBzdGV5YmxlL21jcC1wdWJsaWNAMC4yIl19).
Or install this repo as a plugin: it ships the MCP servers, a skill and a rule.

**VS Code**: [Add Steyble](https://vscode.dev/redirect/mcp/install?name=steyble&config=%7B%22command%22%3A%22npx%22%2C%22args%22%3A%5B%22-y%22%2C%22%40steyble%2Fmcp-server%402%22%5D%2C%22env%22%3A%7B%22STEYBLE_API_KEY%22%3A%22%22%7D%7D) ·
[Add Steyble Developer](https://vscode.dev/redirect/mcp/install?name=steyble-developer&config=%7B%22command%22%3A%22npx%22%2C%22args%22%3A%5B%22-y%22%2C%22%40steyble%2Fmcp-developer%400.2%22%5D%7D)

**Claude Code**:

```bash
claude mcp add steyble -e STEYBLE_API_KEY=b2b_test_your_key -- npx -y @steyble/mcp-server@2
claude mcp add steyble-developer -- npx -y @steyble/mcp-developer@0.2
```

Or as a plugin with the skill: in Claude Code run `/plugin marketplace add steyble/steyble-mcp`, then
`/plugin install steyble@steyble`.

**Gemini CLI**: `gemini extensions install https://github.com/steyble/steyble-mcp` (asks for the key; Enter skips it).

**Docker**: `docker build -t steyble-mcp https://github.com/steyble/steyble-mcp.git`, then run it as an stdio server with
`docker run -i --rm -e STEYBLE_API_KEY steyble-mcp`.

**Cline**: install from the MCP Marketplace, or follow [llms-install.md](llms-install.md).

**Claude Desktop, Windsurf, Cline, any MCP client** (`mcpServers` in its config file):

```json
{
  "mcpServers": {
    "steyble": {
      "command": "npx",
      "args": [
        "-y",
        "@steyble/mcp-server@2"
      ],
      "env": {
        "STEYBLE_API_KEY": "b2b_test_your_key"
      }
    },
    "steyble-developer": {
      "command": "npx",
      "args": [
        "-y",
        "@steyble/mcp-developer@0.2"
      ]
    }
  }
}
```

## Get a key

Self-serve, in about a minute: sign up at [steyble.com/developers/signup](https://steyble.com/developers/signup)
and confirm your email. You get a sandbox key (`b2b_test_…`, fixture answers, nothing charged) and a Free live
key (`b2b_live_…`) at once. They cover swap, bridge, predict, perps, stake, onramp, offramp, wallet; other services are enabled on request.
Keys, usage and upgrades: [steyble.com/developers/dashboard](https://steyble.com/developers/dashboard); packages and
revenue share: [steyble.com/developers#pricing](https://steyble.com/developers#pricing).

Without a key the Platform server still answers `steyble_api_status` and `steyble_api_catalog`, and every
other tool explains how to get one.

## Toolsets

The Platform server starts with 25 core tools so it fits next to your other servers. Turn on more with
`STEYBLE_MCP_TOOLSETS` (for example `core,tx,hyperliquid` or `all`), or let the agent call
`steyble_enable_toolsets` mid-session. `steyble_api_catalog` lists every toolset.

## Security model

- **Read-only by design.** No tool signs, broadcasts or executes a transaction. Build tools return unsigned
  payloads for the user to review and sign.
- **Defense in depth.** Every tool runs through one `defineTool` pipeline: classification, permission policy,
  rate limit, input validation (zod), output sanitization (secret patterns scrubbed), and an audit record that
  holds a SHA-256 hash of the arguments, never the arguments.
- **Your key goes to the Steyble API only**, over HTTPS to `api.steyble.com`. Another `STEYBLE_API_BASE` is ignored
  unless `STEYBLE_ALLOW_CUSTOM_API_BASE=1` is also set, and then the server names the host at start-up. CI scans
  every build for secrets.
- **HTTP is local by default.** `--http` binds to `127.0.0.1`; on any other address
  (`STEYBLE_MCP_HTTP_HOST`) the server will not start without `STEYBLE_MCP_HTTP_TOKEN`, checked in constant time.

## Develop

```bash
npm ci
npm run verify          # build, secret scan, branded-URL gate, tests
STEYBLE_API_KEY=b2b_test_... npm run start:platform
```

## License

MIT. See [LICENSE](LICENSE).
