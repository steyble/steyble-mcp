# syntax=docker/dockerfile:1
# Steyble Platform MCP server over stdio.
#   docker build -t steyble-mcp .
#   docker run -i --rm -e STEYBLE_API_KEY steyble-mcp
# Without STEYBLE_API_KEY the discovery tools still work.
FROM node:22-alpine@sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY tsconfig.json ./
COPY shared ./shared
COPY security ./security
COPY servers ./servers
COPY scripts ./scripts
RUN npm run build && npm prune --omit=dev

FROM node:22-alpine@sha256:1314fb30ec37592d5845e5a160d522c0e680972aa534549940b8d73bde88481a
LABEL io.modelcontextprotocol.server.name="com.steyble/mcp-server" \
      org.opencontainers.image.title="Steyble MCP server" \
      org.opencontainers.image.version="2.0.0" \
      org.opencontainers.image.source="https://github.com/steyble/steyble-mcp" \
      org.opencontainers.image.licenses="MIT"
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=node:node /app/package.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
USER node
ENTRYPOINT ["node", "dist/servers/platform/server.js"]
