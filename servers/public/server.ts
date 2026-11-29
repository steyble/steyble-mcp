#!/usr/bin/env node
import { createServer, SERVER_NAME } from './index.js';
import { runServer, repoRootFrom } from '../../shared/bootstrap.js';

const repoRoot = repoRootFrom(import.meta.url);
const { server, config } = createServer(repoRoot);

runServer(server, config, SERVER_NAME).catch((err) => {
  console.error('Fatal error:', err);
  process.exit(1);
});
