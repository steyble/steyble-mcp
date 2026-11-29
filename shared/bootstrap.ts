/**
 * Shared transport bootstrap for MCP servers (stdio default, --http opt-in).
 * HTTP transport enables a /health endpoint and a /mcp endpoint.
 */

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import type { McpConfig } from './config.js';

export async function runServer(
  server: McpServer,
  config: McpConfig,
  serverName: string,
): Promise<void> {
  const useHttp = process.argv.slice(2).includes('--http');

  if (useHttp) {
    const { StreamableHTTPServerTransport } = await import(
      '@modelcontextprotocol/sdk/server/streamableHttp.js'
    );
    const { createServer: createHttpServer } = await import('node:http');
    const port = config.httpPort;

    const httpServer = createHttpServer(async (req, res) => {
      const url = new URL(req.url ?? '/', `http://localhost:${port}`);
      if (url.pathname === '/health') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ status: 'ok', server: serverName, env: config.env }));
        return;
      }
      if (url.pathname === '/mcp') {
        // 1. DNS-rebind protection: only accept localhost Host headers unless an
        //    explicit Origin allowlist is configured.
        const host = (req.headers.host ?? '').split(':')[0];
        const localhostOnly = config.httpAllowedOrigins.length === 0;
        if (localhostOnly && host && host !== 'localhost' && host !== '127.0.0.1') {
          res.writeHead(403);
          res.end('Forbidden host');
          return;
        }

        // 2. Origin allowlist (CORS): reject cross-origin requests not on the list.
        const origin = req.headers.origin;
        if (origin) {
          if (config.httpAllowedOrigins.length > 0 && !config.httpAllowedOrigins.includes(origin)) {
            res.writeHead(403);
            res.end('Origin not allowed');
            return;
          }
          if (config.httpAllowedOrigins.includes(origin)) {
            res.setHeader('Access-Control-Allow-Origin', origin);
            res.setHeader('Vary', 'Origin');
          }
        }

        // 3. Optional bearer-token auth (required if configured).
        if (config.httpAuthToken) {
          const auth = req.headers.authorization ?? '';
          const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
          if (token !== config.httpAuthToken) {
            res.writeHead(401);
            res.end('Unauthorized');
            return;
          }
        }

        const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
        await server.connect(transport);
        await transport.handleRequest(req, res);
        return;
      }
      res.writeHead(404);
      res.end('Not found');
    });

    httpServer.listen(port, () => {
      console.error(`${serverName} (HTTP) on http://localhost:${port}/mcp [env=${config.env}]`);
    });
  } else {
    const transport = new StdioServerTransport();
    await server.connect(transport);
    console.error(`${serverName} running on stdio [env=${config.env}, identity=${config.identity}]`);
  }
}

/** Compute the repo root from a compiled server file at mcp/dist/servers/<name>/server.js */
export function repoRootFrom(metaUrl: string): string {
  const here = dirname(fileURLToPath(metaUrl));
  return resolve(here, '..', '..', '..', '..');
}
