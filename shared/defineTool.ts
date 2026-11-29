/**
 * defineTool — the single registration path for every Steyble MCP tool.
 *
 * It ENFORCES the security model at registration AND call time:
 *   classification invariants (throws on registration if violated)
 *   -> input schema validation (via MCP SDK + zod)
 *   -> permission check (identity/env/sensitivity)
 *   -> rate limit
 *   -> handler
 *   -> output sanitization (secret scan + masking)
 *   -> audit log
 *
 * A tool that does not go through defineTool is not allowed to register.
 */

import type { McpServer, RegisteredTool } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { z, ZodRawShape } from 'zod';
import { validateClassification, type ToolClassification } from './classification.js';
import type { ToolContext, ToolResult } from './types.js';
import { sanitizeOutput } from './sanitize.js';
import { checkRateLimit, limitFor } from './rateLimit.js';
import { AuditLogger } from './audit.js';
import { checkPermission } from '../security/permissions.js';
import type { McpEnv } from './config.js';

export interface DefinedTool<Shape extends ZodRawShape> {
  name: string;
  title: string;
  description: string;
  classification: ToolClassification;
  inputSchema: Shape;
  /** Mask wallet addresses in output (for medium+ sensitivity tools that surface addresses). */
  maskWallets?: boolean;
  /** True when the tool reaches a service outside this process (an API, a chain). Sent as `openWorldHint`. */
  openWorld?: boolean;
  /** Output is Steyble API JSON: sanitize with the market-data profile (`sanitizeOutput`). */
  marketData?: boolean;
  handler: (input: z.infer<z.ZodObject<Shape>>, ctx: ToolContext) => Promise<ToolResult> | ToolResult;
}

/**
 * MCP tool annotations, derived from the classification so a client's "read-only" badge can never disagree with
 * the security contract the tool was registered under.
 */
export function annotationsFor(tool: AnyDefinedTool) {
  const { mutation } = tool.classification;
  return {
    title: tool.title,
    readOnlyHint: mutation === 'read-only',
    destructiveHint: mutation === 'destructive',
    idempotentHint: mutation === 'read-only',
    openWorldHint: tool.openWorld ?? false,
  };
}

export function defineTool<Shape extends ZodRawShape>(tool: DefinedTool<Shape>): DefinedTool<Shape> {
  const errors = validateClassification(tool.name, tool.classification);
  if (errors.length > 0) {
    throw new Error(`Invalid tool classification:\n${errors.join('\n')}`);
  }
  return tool;
}

/**
 * Loosely-typed tool, used where heterogeneous tools are collected into arrays.
 * Each concrete DefinedTool<Shape> is assignable to this.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyDefinedTool = DefinedTool<any>;

export interface RegisterDeps {
  env: McpEnv;
  identity: string;
  tenantId?: string;
  audit: AuditLogger;
}

function errorResult(message: string): ToolResult {
  return { content: [{ type: 'text', text: message }], isError: true };
}

export function registerDefinedTool(
  server: McpServer,
  tool: AnyDefinedTool,
  deps: RegisterDeps,
): RegisteredTool {
  // The MCP SDK validates input against inputSchema before the handler runs.
  const callback = async (input: Record<string, unknown>) => {
      const start = Date.now();
      const ctx: ToolContext = {
        identity: deps.identity,
        tenantId: deps.tenantId,
        environment: deps.env,
      };

      const audit = (
        status:
          | 'ok'
          | 'error'
          | 'denied'
          | 'rate_limited'
          | 'security_incident',
        redactionCount = 0,
      ) => {
        if (!tool.classification.auditRequired && status === 'ok') return;
        deps.audit.log({
          identity: deps.identity,
          tenantId: deps.tenantId,
          tool: tool.name,
          environment: deps.env,
          classification: tool.classification,
          args: input,
          status,
          latencyMs: Date.now() - start,
          redactionCount,
        });
      };

      // 1. Permission check
      const perm = checkPermission(deps.identity, deps.env, tool.classification);
      if (!perm.allowed) {
        audit('denied');
        return errorResult(`Permission denied: ${perm.reason}`);
      }

      // 2. Rate limit
      if (tool.classification.rateLimitNeeded) {
        const limit = limitFor(tool.classification.sensitivity, tool.classification.mutation);
        const rl = checkRateLimit(`${deps.identity}:${tool.name}`, limit);
        if (!rl.allowed) {
          audit('rate_limited');
          return errorResult(`Rate limited: max ${rl.limitPerMin}/min for ${tool.name}`);
        }
      }

      // 3. Handler
      let result: ToolResult;
      try {
        result = await tool.handler(input, ctx);
      } catch (err) {
        audit('error');
        // Safe error: never leak internals.
        return errorResult(`Tool '${tool.name}' failed. See server audit log for the request id.`);
      }

      // 4. Output sanitization (fail-closed)
      let totalRedactions = 0;
      try {
        result = {
          ...result,
          content: result.content.map((c) => {
            if (c.type !== 'text') return c;
            const s = sanitizeOutput(c.text, { maskWallets: tool.maskWallets, marketData: tool.marketData });
            totalRedactions += s.redactionCount;
            return { type: 'text', text: s.text };
          }),
        };
      } catch {
        audit('security_incident');
        return errorResult('Output withheld: sanitization failed (fail-closed).');
      }

      if (totalRedactions > 0) {
        audit('security_incident', totalRedactions);
      } else {
        audit(result.isError ? 'error' : 'ok');
      }

      return result;
  };

  return server.registerTool(
    tool.name,
    {
      title: tool.title,
      description: tool.description,
      inputSchema: tool.inputSchema,
      annotations: annotationsFor(tool),
    },
    // Cast: the SDK infers a per-schema callback type; our wrapper is schema-agnostic
    // but the SDK validates input against inputSchema at runtime before calling it.
    callback as unknown as Parameters<typeof server.registerTool>[2],
  );
}
