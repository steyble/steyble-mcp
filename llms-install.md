# Installing the Steyble MCP server

Steps for an AI agent installing this server for a user. The server is read-only: it returns quotes, market data and
unsigned transactions, and never signs, sends or moves funds.

## 1. Check Node.js

Run `node --version`. Node.js 20 or newer is needed; `npx` comes with it.

## 2. Get an API key (optional, recommended)

Ask the user for a Steyble API key. If they have none, send them to https://steyble.com/developers/signup: after confirming the
email they get a sandbox key (`b2b_test_…`, fixture answers, nothing charged) and a Free live key (`b2b_live_…`).
The sandbox key is enough to try every tool.

Without a key the server still starts: `steyble_api_status` and `steyble_api_catalog` work, and every other tool
explains how to get a key. Never print the key back or commit it to a file in a repository.

## 3. Add the server to the MCP settings

Add this to the client's MCP settings (for Cline, `cline_mcp_settings.json`), with the user's key in place of
`b2b_test_...`:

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
        "STEYBLE_API_KEY": "b2b_test_..."
      }
    }
  }
}
```

Optional, no key needed: the Developer server writes working requests for every API action and checks a request
before it is sent. Add it next to `steyble`:

```json
{
  "steyble-developer": {
    "command": "npx",
    "args": [
      "-y",
      "@steyble/mcp-developer@0.2"
    ]
  }
}
```

## 4. Verify

1. Reload the MCP servers and confirm `steyble` is connected.
2. Call `steyble_api_status`. It needs no key and should report that the Steyble API is up and its current version.
3. Call `steyble_api_catalog` to list the services and the tools that are on. With a key, try a read such as
   `steyble_swap_tokens`.

If a tool answers 401, the key is wrong or missing; 403 `FORBIDDEN_SERVICE` means that service is not in the key's
package. The tool's `hint` says what to do.
