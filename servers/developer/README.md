# @steyble/mcp-developer: build on the Steyble API with an agent

Integration help for the [Steyble Global API](https://api.steyble.com/v1/docs), with no API key and no network
calls. Every example is the exact request the contract-tested [`@steyble/mcp-server`](https://www.npmjs.com/package/@steyble/mcp-server)
tool sends, with real token addresses and the right units, so it works as written once you add a key.

## Install

[![Add to Cursor](https://cursor.com/deeplink/mcp-install-dark.svg)](cursor://anysphere.cursor-deeplink/mcp/install?name=steyble-developer&config=eyJjb21tYW5kIjoibnB4IiwiYXJncyI6WyIteSIsIkBzdGV5YmxlL21jcC1kZXZlbG9wZXJAMC4yIl19)

```json
{
  "mcpServers": {
    "steyble-developer": { "command": "npx", "args": ["-y", "@steyble/mcp-developer@0.2"] }
  }
}
```

Claude Code: `claude mcp add steyble-developer -- npx -y @steyble/mcp-developer@0.2`

## Tools (7)

| Tool | What it gives you |
|---|---|
| `get_api_docs` | Base URL, auth, response and error format, rate limits, pricing, and every service with its actions, units, required fields and Platform MCP tool |
| `generate_api_example` | A working request for any action, as curl, TypeScript (fetch) and Python |
| `validate_api_request` | Checks a request before you send it: method, required fields, field names the API ignores (`fromChainId`, `marketId`, …), 0x addresses, smallest units |
| `generate_sdk_snippet` | One action as TypeScript, Python or curl, with error handling and the fee read from `_platform.fee` |
| `explain_webhook_event` | The 44 webhook events, the signed envelope, delivery headers and retries, registration, and HMAC verification code (TypeScript, Python) |
| `get_integration_guide` | From sandbox key to live traffic for one service, with the first request |
| `troubleshoot_integration_error` | An HTTP status, code or message, turned into the cause and the fix |

Required fields come from the API's own request schemas, and a test re-derives them on every build.

## Security and scope

- **No API key, no API calls.** Every tool is deterministic and local. To call the API, use `@steyble/mcp-server`.
- **Read-only, public audience, no secrets.** Rate-limited and output-sanitized through the shared Steyble MCP
  security layer.
- Generated code is a starting point: keep the key on your server and review before production.

## License

MIT
