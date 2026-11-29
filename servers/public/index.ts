import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { loadConfig, type McpConfig } from '../../shared/config.js';
import { AuditLogger } from '../../shared/audit.js';
import { registerDefinedTool } from '../../shared/defineTool.js';
import { buildPublicTools } from './tools.js';

export const SERVER_NAME = '@steyble/mcp-public';
export const SERVER_VERSION = '0.2.0';

export function createServer(repoRoot: string): { server: McpServer; config: McpConfig } {
  const config = loadConfig(repoRoot);
  const audit = new AuditLogger(SERVER_NAME, config.auditSink);
  const server = new McpServer(
    { name: SERVER_NAME, version: SERVER_VERSION },
    {
      instructions:
        'Public facts about Steyble (what it offers, pricing, FAQ) and general Web3 education. Use search_public_docs for questions about Steyble and get_public_api_docs for the API overview. For integration help install @steyble/mcp-developer; to call the API install @steyble/mcp-server.',
    },
  );
  // Public server defaults to the anonymous-safe identity regardless of host env.
  const deps = { env: config.env, identity: 'anonymous', audit };

  for (const tool of buildPublicTools(config)) {
    registerDefinedTool(server, tool, deps);
  }

  server.registerPrompt(
    'generate_public_api_example',
    {
      title: 'Generate Public API Example',
      description: 'Public workflow: generate a safe API/wallet example.',
      argsSchema: { topic: z.string().optional() },
    },
    ({ topic }) => ({
      messages: [
        {
          role: 'user' as const,
          content: {
            type: 'text' as const,
            text: `Produce a safe, public example for "${topic ?? 'wallet integration'}": use get_public_api_docs, generate_wallet_integration_example, and generate_testnet_example. Keep everything public and non-sensitive.`,
          },
        },
      ],
    }),
  );

  return { server, config };
}
