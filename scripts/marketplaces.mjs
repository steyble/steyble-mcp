/**
 * Manifests for the marketplaces that read the public repository: Claude Code's network declaration, the Gemini CLI
 * extension and its context file, Cline's llms-install.md, and the Docker image. Pure builders: the export writes them,
 * and tests/distribution.test.ts checks them.
 */

export const KEY = 'STEYBLE_API_KEY';

/**
 * What the plugin's parts reach: the API (tools), npm (npx fetches the servers), steyble.com (sign-up and docs links
 * in the skill and tool hints).
 */
export const NETWORK_HOSTS = ['api.steyble.com', 'registry.npmjs.org', 'steyble.com'];

/** node:22-alpine, the multi-arch index digest. Bump deliberately; Dependabot-style drift would change the build. */
export const NODE_IMAGE = 'node:22-alpine@sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a';

export const SIGNUP_URL = 'https://steyble.com/developers/signup';

/** Gemini CLI extension. The key is a sensitive setting: Gemini passes an extension only the variables it declares. */
export function geminiExtension({ version, description, platformArgs, developerArgs }) {
  return {
    name: 'steyble',
    version,
    description,
    mcpServers: {
      steyble: { command: 'npx', args: platformArgs, env: { [KEY]: `\${${KEY}}` } },
      'steyble-developer': { command: 'npx', args: developerArgs },
    },
    contextFileName: 'GEMINI.md',
    settings: [
      {
        name: 'Steyble API key',
        description: `b2b_test_… (sandbox, free) or b2b_live_…, from ${SIGNUP_URL}. Optional: without it the discovery tools still work.`,
        envVar: KEY,
        sensitive: true,
      },
    ],
  };
}

/** Sections of the steyble-api skill that a model needs in every session; the code sample stays in the skill. */
const CONTEXT_SECTIONS = ['Use the MCP tools when they are installed', 'Units and addresses: the usual failure', 'Getting a key', 'Not offered'];

/** GEMINI.md, cut from the skill so the two never disagree. */
export function geminiContext(skillMarkdown) {
  const body = skillMarkdown.replace(/^---\n[\s\S]*?\n---\n/, '').trim();
  const [head, ...rest] = body.split(/\n(?=## )/);
  const sections = rest.filter((s) => CONTEXT_SECTIONS.some((title) => s.startsWith(`## ${title}`)));
  if (sections.length !== CONTEXT_SECTIONS.length) {
    throw new Error(`steyble-api skill: expected sections ${CONTEXT_SECTIONS.join(', ')}`);
  }
  const intro = head.replace(/^# .*\n+/, '');
  return `# Steyble MCP\n\n${intro.trim()}\n\nEvery tool is read-only: none signs, sends or moves funds.\n\n${sections.map((s) => s.trim()).join('\n\n')}\n`;
}

/** llms-install.md: what an installing agent (Cline's marketplace) follows. */
export function llmsInstall({ platformArgs, developerArgs }) {
  const config = {
    mcpServers: {
      steyble: { command: 'npx', args: platformArgs, env: { [KEY]: 'b2b_test_...' } },
    },
  };
  const devConfig = { 'steyble-developer': { command: 'npx', args: developerArgs } };
  return `# Installing the Steyble MCP server

Steps for an AI agent installing this server for a user. The server is read-only: it returns quotes, market data and
unsigned transactions, and never signs, sends or moves funds.

## 1. Check Node.js

Run \`node --version\`. Node.js 20 or newer is needed; \`npx\` comes with it.

## 2. Get an API key (optional, recommended)

Ask the user for a Steyble API key. If they have none, send them to ${SIGNUP_URL}: after confirming the
email they get a sandbox key (\`b2b_test_…\`, fixture answers, nothing charged) and a Free live key (\`b2b_live_…\`).
The sandbox key is enough to try every tool.

Without a key the server still starts: \`steyble_api_status\` and \`steyble_api_catalog\` work, and every other tool
explains how to get a key. Never print the key back or commit it to a file in a repository.

## 3. Add the server to the MCP settings

Add this to the client's MCP settings (for Cline, \`cline_mcp_settings.json\`), with the user's key in place of
\`b2b_test_...\`:

\`\`\`json
${JSON.stringify(config, null, 2)}
\`\`\`

Optional, no key needed: the Developer server writes working requests for every API action and checks a request
before it is sent. Add it next to \`steyble\`:

\`\`\`json
${JSON.stringify(devConfig, null, 2)}
\`\`\`

## 4. Verify

1. Reload the MCP servers and confirm \`steyble\` is connected.
2. Call \`steyble_api_status\`. It needs no key and should report that the Steyble API is up and its current version.
3. Call \`steyble_api_catalog\` to list the services and the tools that are on. With a key, try a read such as
   \`steyble_swap_tokens\`.

If a tool answers 401, the key is wrong or missing; 403 \`FORBIDDEN_SERVICE\` means that service is not in the key's
package. The tool's \`hint\` says what to do.
`;
}

/** Builds and runs the Platform server over stdio as a non-root user. */
export function dockerfile({ serverName, version, repoUrl }) {
  return `# syntax=docker/dockerfile:1
# Steyble Platform MCP server over stdio.
#   docker build -t steyble-mcp .
#   docker run -i --rm -e ${KEY} steyble-mcp
# Without ${KEY} the discovery tools still work.
FROM ${NODE_IMAGE} AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY tsconfig.json ./
COPY shared ./shared
COPY security ./security
COPY servers ./servers
COPY scripts ./scripts
RUN npm run build && npm prune --omit=dev

FROM ${NODE_IMAGE}
LABEL io.modelcontextprotocol.server.name="${serverName}" \\
      org.opencontainers.image.title="Steyble MCP server" \\
      org.opencontainers.image.version="${version}" \\
      org.opencontainers.image.source="${repoUrl}" \\
      org.opencontainers.image.licenses="MIT"
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /app/package.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
USER node
ENTRYPOINT ["node", "dist/servers/platform/server.js"]
`;
}

export const DOCKERIGNORE = `node_modules
dist
publish/build
.git
.github
tests
*.log
.env
.env.*
`;
