# Security

Report a vulnerability to security@steyble.com, not in a public issue.

The servers are read-only: no tool signs, sends or moves funds, and none accepts a private key or seed phrase. The
Platform server sends the API key only to `https://api.steyble.com`, unless the operator sets both
`STEYBLE_API_BASE` and `STEYBLE_ALLOW_CUSTOM_API_BASE=1`. With `--http` a server binds to `127.0.0.1` and
refuses to start on another address without `STEYBLE_MCP_HTTP_TOKEN`.

In scope: an issue that breaks one of those properties, leaks an API key, sends it anywhere else, or reaches
`/mcp` on a non-loopback address without the token. So is any output that names a host other than
`api.steyble.com` or `steyble.com`.
