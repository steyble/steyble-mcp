import { test } from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { defineTool, registerDefinedTool } from '../shared/defineTool.js';
import { AuditLogger } from '../shared/audit.js';

export async function connect(server: McpServer): Promise<Client> {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test-client', version: '0.0.0' });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  return client;
}

test('annotations reach the client and follow the classification', async () => {
  const server = new McpServer({ name: 'annotations-test', version: '0.0.0' });
  const deps = { env: 'dev' as const, identity: 'local-dev', audit: new AuditLogger('test', 'none') };
  const base = {
    audience: 'internal' as const,
    environment: 'dev-only' as const,
    sensitivity: 'low' as const,
    rateLimitNeeded: false,
  };
  registerDefinedTool(
    server,
    defineTool({
      name: 'reader',
      title: 'Reader',
      description: 'reads',
      classification: { ...base, mutation: 'read-only', requiresApproval: false, auditRequired: false },
      openWorld: true,
      inputSchema: { q: z.string().optional() },
      handler: () => ({ content: [{ type: 'text', text: 'ok' }] }),
    }),
    deps,
  );
  registerDefinedTool(
    server,
    defineTool({
      name: 'wiper',
      title: 'Wiper',
      description: 'destroys',
      classification: { ...base, mutation: 'destructive', requiresApproval: true, auditRequired: true },
      inputSchema: {},
      handler: () => ({ content: [{ type: 'text', text: 'gone' }] }),
    }),
    deps,
  );

  const client = await connect(server);
  const { tools } = await client.listTools();
  const reader = tools.find((t) => t.name === 'reader')!;
  const wiper = tools.find((t) => t.name === 'wiper')!;
  assert.deepEqual(reader.annotations, {
    title: 'Reader',
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: true,
  });
  assert.equal(wiper.annotations?.readOnlyHint, false);
  assert.equal(wiper.annotations?.destructiveHint, true);
  assert.equal(wiper.annotations?.openWorldHint, false);
  await client.close();
});
