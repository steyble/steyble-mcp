/**
 * Tool classification — the security contract every Steyble MCP tool must declare.
 * Enforced at registration time by defineTool(): a tool without a valid classification cannot register.
 */

export type Audience = 'public' | 'internal' | 'client' | 'admin';
export type Mutation = 'read-only' | 'propose' | 'write' | 'destructive';
export type Environment = 'dev-safe' | 'dev-only' | 'prod-safe' | 'prod-restricted';
export type Sensitivity = 'low' | 'medium' | 'high' | 'critical';

export interface ToolClassification {
  audience: Audience;
  mutation: Mutation;
  environment: Environment;
  requiresApproval: boolean;
  sensitivity: Sensitivity;
  auditRequired: boolean;
  rateLimitNeeded: boolean;
}

/**
 * Validate a tool's classification against the mandatory security invariants.
 * Returns the list of violations (empty = valid). defineTool() throws if non-empty.
 */
export function validateClassification(
  toolName: string,
  c: ToolClassification,
): string[] {
  const errors: string[] = [];

  // destructive ⇒ approval + audit + never public
  if (c.mutation === 'destructive') {
    if (!c.requiresApproval) errors.push(`${toolName}: destructive tools require approval`);
    if (!c.auditRequired) errors.push(`${toolName}: destructive tools require audit`);
    if (c.audience === 'public') errors.push(`${toolName}: destructive tools cannot be public`);
  }

  // write ⇒ audit required
  if (c.mutation === 'write' && !c.auditRequired) {
    errors.push(`${toolName}: write tools require audit`);
  }

  // public ⇒ read-only and low sensitivity (medium needs explicit review elsewhere)
  if (c.audience === 'public') {
    if (c.mutation !== 'read-only') {
      errors.push(`${toolName}: public tools must be read-only`);
    }
    if (c.sensitivity !== 'low') {
      errors.push(`${toolName}: public tools must be low sensitivity`);
    }
  }

  // high/critical sensitivity ⇒ audit + rate limit + not public
  if (c.sensitivity === 'high' || c.sensitivity === 'critical') {
    if (!c.auditRequired) errors.push(`${toolName}: ${c.sensitivity} sensitivity requires audit`);
    if (!c.rateLimitNeeded) errors.push(`${toolName}: ${c.sensitivity} sensitivity requires rate limiting`);
    if (c.audience === 'public') errors.push(`${toolName}: ${c.sensitivity} sensitivity cannot be public`);
  }

  return errors;
}
