/**
 * Shared transport bootstrap for MCP servers (stdio default, --http opt-in).
 * HTTP transport enables a /health endpoint and a /mcp endpoint; see httpGuard.ts for who may reach /mcp.
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import type { Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import type { McpConfig } from './config.js';
import { authorizeMcpRequest, checkHttpStartup, formatAddress } from './httpGuard.js';

export async function runServer(
  server: McpServer,
  config: McpConfig,
  serverName: string,
): Promise<void> {
  const useHttp = process.argv.slice(2).includes('--http');

  if (useHttp) {
    await startHttpServer(server, config, serverName);
  } else {
    const transport = new StdioServerTransport();
    await server.connect(transport);
    console.error(`${serverName} running on stdio [env=${config.env}, identity=${config.identity}]`);
  }
}

/**
 * Starts the Streamable HTTP transport on `config.httpHost:config.httpPort` (port 0 picks a free one). Rejects,
 * before binding, when the host is not loopback and no token is set.
 */
export async function startHttpServer(server: McpServer, config: McpConfig, serverName: string): Promise<HttpServer> {
  const startup = checkHttpStartup(config.httpHost, config.httpAuthToken);
  if (!startup.ok) throw new Error(startup.error);

  const { StreamableHTTPServerTransport } = await import('@modelcontextprotocol/sdk/server/streamableHttp.js');
  const { createServer: createHttpServer } = await import('node:http');
  const policy = { allowedOrigins: config.httpAllowedOrigins, token: config.httpAuthToken, bindHost: config.httpHost };

  const httpServer = createHttpServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    if (url.pathname === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok', server: serverName, env: config.env }));
      return;
    }
    if (url.pathname === '/mcp') {
      const decision = authorizeMcpRequest(
        { host: req.headers.host, origin: req.headers.origin, authorization: req.headers.authorization },
        policy,
      );
      if (decision.status !== 200) {
        res.writeHead(decision.status, decision.status === 401 ? { 'WWW-Authenticate': 'Bearer' } : {});
        res.end(decision.reason);
        return;
      }
      if (decision.allowOrigin) {
        res.setHeader('Access-Control-Allow-Origin', decision.allowOrigin);
        res.setHeader('Vary', 'Origin');
      }

      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
      await server.connect(transport);
      await transport.handleRequest(req, res);
      return;
    }
    res.writeHead(404);
    res.end('Not found');
  });

  await new Promise<void>((resolveListen, rejectListen) => {
    httpServer.once('error', rejectListen);
    httpServer.listen(config.httpPort, config.httpHost, () => {
      httpServer.off('error', rejectListen);
      resolveListen();
    });
  });
  const bound = httpServer.address() as AddressInfo;
  const auth = config.httpAuthToken ? 'bearer token required' : 'no token, loopback only';
  console.error(
    `${serverName} (HTTP) on http://${formatAddress(bound.address, bound.port)}/mcp [env=${config.env}, ${auth}]`,
  );
  return httpServer;
}

/** Compute the repo root from a compiled server file at mcp/dist/servers/<name>/server.js */
export function repoRootFrom(metaUrl: string): string {
  const here = dirname(fileURLToPath(metaUrl));
  return resolve(here, '..', '..', '..', '..');
}
