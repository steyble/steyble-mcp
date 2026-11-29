import { TOOLSET_NAMES, type PlatformTool, type Toolset } from './tools.js';

export const CORE = 'core';
export const ALL = 'all';

export interface Selection {
  /** Names of the tools to switch on at start. */
  active: Set<string>;
  /** Toolsets fully on. `core` alone leaves none fully on. */
  toolsets: Toolset[];
  unknown: string[];
}

/**
 * Which tools start enabled. `STEYBLE_MCP_TOOLSETS` takes toolset names, `core` (the default: the best read and
 * quote tool of each product, sized to sit next to other servers) and `all`. Discovery is always on.
 */
export function selectTools(tools: PlatformTool[], requested: string[]): Selection {
  const names = requested.length > 0 ? requested : [CORE];
  const unknown = names.filter((n) => n !== CORE && n !== ALL && !TOOLSET_NAMES.includes(n as Toolset));
  const toolsets = names.includes(ALL)
    ? [...TOOLSET_NAMES]
    : (names.filter((n) => TOOLSET_NAMES.includes(n as Toolset)) as Toolset[]);
  const withCore = names.includes(CORE);
  const active = new Set(
    tools
      .filter((t) => t.toolset === 'discovery' || toolsets.includes(t.toolset) || (withCore && t.core))
      .map((t) => t.tool.name),
  );
  return { active, toolsets, unknown };
}
