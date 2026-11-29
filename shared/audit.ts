/**
 * Audit logger for MCP tool calls. Args are sanitized + hashed, never stored raw.
 * Default sink is stderr (stdout is reserved for the stdio transport).
 */

import { createHash } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import { scanAndRedact } from './sanitize.js';
import type { ToolClassification } from './classification.js';

export interface AuditRecord {
  timestamp: string;
  identity: string;
  tenantId?: string;
  server: string;
  tool: string;
  /** Runtime environment the tool ran in (dev/staging/prod). */
  environment: string;
  classification: ToolClassification;
  argsHash: string;
  status: 'ok' | 'error' | 'denied' | 'rate_limited' | 'security_incident';
  latencyMs: number;
  redactionCount: number;
}

function hashArgs(args: unknown): string {
  try {
    const json = JSON.stringify(args ?? {});
    const sanitized = scanAndRedact(json).text;
    return createHash('sha256').update(sanitized).digest('hex').slice(0, 16);
  } catch {
    return 'unhashable';
  }
}

export class AuditLogger {
  private readonly httpToken: string;

  constructor(
    private readonly server: string,
    private readonly sink: string = 'stderr',
    httpToken?: string,
  ) {
    this.httpToken = httpToken ?? process.env.STEYBLE_MCP_AUDIT_TOKEN ?? '';
  }

  log(record: Omit<AuditRecord, 'timestamp' | 'server' | 'argsHash'> & { args: unknown }): void {
    const { args, ...rest } = record;
    const full: AuditRecord = {
      timestamp: new Date().toISOString(),
      server: this.server,
      argsHash: hashArgs(args),
      ...rest,
    };
    const line = JSON.stringify({ type: 'mcp_audit', ...full });

    // HTTP sink (an audit collector you run). Never blocks the tool call and never
    // throws — falls back to stderr on failure. The MCP process holds only the
    // collector's ingest token, never a database credential.
    if (this.sink.startsWith('http://') || this.sink.startsWith('https://')) {
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (this.httpToken) headers['x-mcp-audit-token'] = this.httpToken;
        void fetch(this.sink, { method: 'POST', headers, body: JSON.stringify(full) }).then(
          () => {},
          () => process.stderr.write(line + '\n'),
        );
      } catch {
        process.stderr.write(line + '\n');
      }
      return;
    }

    if (this.sink.startsWith('file:')) {
      try {
        appendFileSync(this.sink.slice('file:'.length), line + '\n');
        return;
      } catch {
        // fall through to stderr if file write fails
      }
    }
    process.stderr.write(line + '\n');
  }
}
