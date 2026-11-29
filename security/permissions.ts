/**
 * Authorization layer: maps an identity to allowed audiences/environments and a
 * maximum data sensitivity. Deny-by-default: an identity without a policy entry gets the default grant (public
 * tools, low sensitivity), from policy.json.
 */

import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import type { Audience, Sensitivity, ToolClassification } from '../shared/classification.js';
import type { McpEnv } from '../shared/config.js';

const SENSITIVITY_RANK: Record<Sensitivity, number> = {
  low: 0,
  medium: 1,
  high: 2,
  critical: 3,
};

interface Grant {
  allowedAudiences: Audience[];
  allowedEnvironments: McpEnv[];
  maxSensitivity: Sensitivity;
}

interface PolicyFile {
  default: Grant;
  identities: Record<string, Grant>;
}

let cachedPolicy: PolicyFile | null = null;

function loadPolicy(): PolicyFile {
  if (cachedPolicy) return cachedPolicy;
  const here = dirname(fileURLToPath(import.meta.url));
  // Look next to the module (works for tsx/source and when copied into dist),
  // then fall back to the source security/ dir (when running uncopied from dist).
  const candidates = [
    join(here, 'policy.json'),
    join(here, '..', '..', 'security', 'policy.json'),
  ];
  for (const p of candidates) {
    if (existsSync(p)) {
      cachedPolicy = JSON.parse(readFileSync(p, 'utf8')) as PolicyFile;
      return cachedPolicy;
    }
  }
  throw new Error('MCP authorization policy.json not found');
}

export function grantFor(identity: string): Grant {
  const policy = loadPolicy();
  return policy.identities[identity] ?? policy.default;
}

export interface PermissionDecision {
  allowed: boolean;
  reason?: string;
}

export function checkPermission(
  identity: string,
  env: McpEnv,
  classification: ToolClassification,
): PermissionDecision {
  const grant = grantFor(identity);

  if (!grant.allowedAudiences.includes(classification.audience)) {
    return { allowed: false, reason: `identity '${identity}' may not call ${classification.audience} tools` };
  }
  if (!grant.allowedEnvironments.includes(env)) {
    return { allowed: false, reason: `identity '${identity}' may not operate in '${env}'` };
  }
  if (SENSITIVITY_RANK[classification.sensitivity] > SENSITIVITY_RANK[grant.maxSensitivity]) {
    return { allowed: false, reason: `identity '${identity}' exceeds max sensitivity '${grant.maxSensitivity}'` };
  }

  // Environment hard rules
  if (classification.environment === 'dev-only' && env !== 'dev') {
    return { allowed: false, reason: `dev-only tool cannot run in '${env}'` };
  }
  if (classification.environment === 'prod-restricted' && env === 'prod' && classification.requiresApproval) {
    // Production-restricted + approval-required tools never auto-run in prod.
    return { allowed: false, reason: `prod-restricted tool requires explicit approval flow in prod` };
  }

  return { allowed: true };
}
