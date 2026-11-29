/**
 * Environment-based config loader. No production secret is ever embedded here.
 * The environment defaults to `dev`; anything else must be set explicitly with STEYBLE_MCP_ENV.
 */

export type McpEnv = 'dev' | 'staging' | 'prod';

export interface McpConfig {
  env: McpEnv;
  identity: string;
  auditSink: string;
  docsRoot: string;
  backlogFile: string;
  httpPort: number;
  /** Allowlisted Origins for HTTP transport. Empty = same-origin/no-origin only. */
  httpAllowedOrigins: string[];
  /** Optional bearer token required on the HTTP /mcp endpoint. Empty = no auth (localhost only). */
  httpAuthToken: string;
}

function parseEnv(value: string | undefined): McpEnv {
  if (value === 'staging' || value === 'prod') return value;
  return 'dev';
}

export function loadConfig(repoRoot: string): McpConfig {
  return {
    env: parseEnv(process.env.STEYBLE_MCP_ENV),
    identity: process.env.STEYBLE_MCP_IDENTITY || 'anonymous',
    auditSink: process.env.STEYBLE_MCP_AUDIT_SINK || 'stderr',
    docsRoot: process.env.STEYBLE_MCP_DOCS_ROOT || repoRoot,
    /** Empty unless STEYBLE_MCP_BACKLOG_FILE is set; a server that writes a backlog supplies its own default. */
    backlogFile: process.env.STEYBLE_MCP_BACKLOG_FILE || '',
    httpPort: parseInt(process.env.PORT || '3100', 10),
    httpAllowedOrigins: (process.env.STEYBLE_MCP_HTTP_ORIGINS || '')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
    httpAuthToken: process.env.STEYBLE_MCP_HTTP_TOKEN || '',
  };
}