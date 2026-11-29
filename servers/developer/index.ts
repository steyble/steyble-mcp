import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { loadConfig, type McpConfig } from '../../shared/config.js';
import { AuditLogger } from '../../shared/audit.js';
import { registerDefinedTool } from '../../shared/defineTool.js';
import { buildDeveloperTools } from './tools.js';

export const SERVER_NAME = '@steyble/mcp-developer';
export const SERVER_VERSION = '0.2.0';

export function createServer(repoRoot: string): { server: McpServer; config: McpConfig } {
  const config = loadConfig(repoRoot);
  const audit = new AuditLogger(SERVER_NAME, config.auditSink);
  const server = new McpServer(
    { name: SERVER_NAME, version: SERVER_VERSION },
    {
      instructions:
        'Helps a developer integrate the Steyble Global API (https://api.steyble.com/v1). Start with get_api_docs; generate_api_example gives a request that works as written (real token addresses, smallest units); run validate_api_request on any request you wrote yourself before sending it. No key needed and no network calls. To call the API from the agent itself, install @steyble/mcp-server.',
    },
  );
  const deps = { env: config.env, identity: config.identity, audit };

  for (const tool of buildDeveloperTools(config)) {
    registerDefinedTool(server, tool, deps);
  }

  server.registerPrompt(
    'generate_integration_guide',
    {
      title: 'Generate Integration Guide',
      description: 'Public workflow: produce a complete integration guide for a service.',
      argsSchema: { service: z.string().optional(), language: z.enum(['typescript', 'python']).optional() },
    },
    ({ service, language }) => ({
      messages: [
        {
          role: 'user' as const,
          content: {
            type: 'text' as const,
            text: `Build an integration guide for the "${service ?? 'swap'}" service: call get_integration_guide, then get_api_docs, generate_api_example (action of your choice from get_api_docs), validate_api_request, explain_webhook_event and generate_sdk_snippet (language="${language ?? 'typescript'}"). Present an end-to-end, copy-pasteable walkthrough. Public, read-only.`,
          },
        },
      ],
    }),
  );

  return { server, config };
}
