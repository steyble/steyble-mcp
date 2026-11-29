import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  DEFAULT_HTTP_HOST,
  authorizeMcpRequest,
  bearerMatches,
  checkHttpStartup,
  hostFromHeader,
  isLoopbackHost,
} from '../shared/httpGuard.js';
import { startHttpServer } from '../shared/bootstrap.js';
import { loadConfig, type McpConfig } from '../shared/config.js';

const baseConfig = (over: Partial<McpConfig>): McpConfig => ({
  env: 'dev',
  identity: 'anonymous',
  auditSink: 'stderr',
  docsRoot: process.cwd(),
  backlogFile: '',
  httpPort: 0,
  httpHost: DEFAULT_HTTP_HOST,
  httpAllowedOrigins: [],
  httpAuthToken: '',
  ...over,
});

test('http: binds to loopback by default; STEYBLE_MCP_HTTP_HOST overrides', () => {
  const saved = process.env.STEYBLE_MCP_HTTP_HOST;
  try {
    delete process.env.STEYBLE_MCP_HTTP_HOST;
    assert.equal(loadConfig(process.cwd()).httpHost, '127.0.0.1');
    process.env.STEYBLE_MCP_HTTP_HOST = ' 0.0.0.0 ';
    assert.equal(loadConfig(process.cwd()).httpHost, '0.0.0.0');
  } finally {
    if (saved === undefined) delete process.env.STEYBLE_MCP_HTTP_HOST;
    else process.env.STEYBLE_MCP_HTTP_HOST = saved;
  }
});

test('http: loopback hosts', () => {
  for (const h of ['127.0.0.1', '::1', '[::1]', 'localhost', 'LOCALHOST']) assert.equal(isLoopbackHost(h), true, h);
  for (const h of ['0.0.0.0', '::', '10.0.0.5', 'example.com', '127.0.0.1.example.com']) assert.equal(isLoopbackHost(h), false, h);
});

test('http: refuses to start off loopback without a token (fail closed)', () => {
  for (const h of ['0.0.0.0', '::', '10.0.0.5', 'mcp.example.com']) {
    const d = checkHttpStartup(h, '');
    assert.equal(d.ok, false, h);
    assert.match(!d.ok ? d.error : '', /STEYBLE_MCP_HTTP_TOKEN/);
    assert.equal(checkHttpStartup(h, 'a-long-random-token').ok, true, h);
  }
  for (const h of ['127.0.0.1', '::1', 'localhost']) assert.equal(checkHttpStartup(h, '').ok, true, h);
});

test('http: startHttpServer rejects a non-loopback bind without a token before listening', async () => {
  await assert.rejects(
    startHttpServer(new McpServer({ name: 't', version: '0' }), baseConfig({ httpHost: '0.0.0.0' }), 't'),
    /Refusing to start/,
  );
});

test('http: bearer token comparison', () => {
  assert.equal(bearerMatches('Bearer s3cret-token', 's3cret-token'), true);
  assert.equal(bearerMatches('Bearer s3cret-tokex', 's3cret-token'), false);
  assert.equal(bearerMatches('Bearer s3cret', 's3cret-token'), false);
  assert.equal(bearerMatches('s3cret-token', 's3cret-token'), false);
  assert.equal(bearerMatches(undefined, 's3cret-token'), false);
  assert.equal(bearerMatches('Bearer ', ''), false);
});

test('http: Host header parsing', () => {
  assert.equal(hostFromHeader('localhost:3100'), 'localhost');
  assert.equal(hostFromHeader('[::1]:3100'), '::1');
  assert.equal(hostFromHeader('Example.com'), 'example.com');
  assert.equal(hostFromHeader(undefined), '');
});

test('http: Host and Origin checks stay as defence in depth', () => {
  const loopback = { allowedOrigins: [], token: '', bindHost: '127.0.0.1' };
  assert.equal(authorizeMcpRequest({ host: 'localhost:3100' }, loopback).status, 200);
  assert.equal(authorizeMcpRequest({ host: '[::1]:3100' }, loopback).status, 200);
  assert.equal(authorizeMcpRequest({ host: 'evil.example' }, loopback).status, 403);

  const lan = { allowedOrigins: [], token: 'tok', bindHost: '10.0.0.5' };
  assert.equal(authorizeMcpRequest({ host: '10.0.0.5:3100', authorization: 'Bearer tok' }, lan).status, 200);
  assert.equal(authorizeMcpRequest({ host: 'evil.example', authorization: 'Bearer tok' }, lan).status, 403);
  const wildcard = { allowedOrigins: [], token: 'tok', bindHost: '0.0.0.0' };
  assert.equal(authorizeMcpRequest({ host: '0.0.0.0:3100', authorization: 'Bearer tok' }, wildcard).status, 403);

  const origins = { allowedOrigins: ['https://app.example'], token: 'tok', bindHost: '0.0.0.0' };
  assert.deepEqual(authorizeMcpRequest({ host: 'mcp.example', origin: 'https://app.example', authorization: 'Bearer tok' }, origins), {
    status: 200,
    allowOrigin: 'https://app.example',
  });
  assert.equal(authorizeMcpRequest({ host: 'mcp.example', origin: 'https://evil.example', authorization: 'Bearer tok' }, origins).status, 403);
});

test('http: a configured token is required, and a wrong one is 401', () => {
  const policy = { allowedOrigins: [], token: 'tok-123', bindHost: '127.0.0.1' };
  assert.equal(authorizeMcpRequest({ host: 'localhost' }, policy).status, 401);
  assert.equal(authorizeMcpRequest({ host: 'localhost', authorization: 'Bearer tok-124' }, policy).status, 401);
  assert.equal(authorizeMcpRequest({ host: 'localhost', authorization: 'Bearer tok-123' }, policy).status, 200);
});

test('http: a real server on loopback requires the token on /mcp', async () => {
  const token = 'test-token-0123456789';
  const httpServer = await startHttpServer(
    new McpServer({ name: 't', version: '0' }),
    baseConfig({ httpAuthToken: token }),
    't',
  );
  try {
    const { address, port } = httpServer.address() as AddressInfo;
    assert.equal(address, '127.0.0.1');
    const base = `http://127.0.0.1:${port}`;
    const init = {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 't', version: '0' } },
    };
    const post = (auth?: string) =>
      fetch(`${base}/mcp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          ...(auth ? { Authorization: auth } : {}),
        },
        body: JSON.stringify(init),
      });

    assert.equal((await fetch(`${base}/health`)).status, 200);
    const none = await post();
    assert.equal(none.status, 401);
    assert.equal(none.headers.get('www-authenticate'), 'Bearer');
    assert.equal((await post('Bearer wrong-token-0123456789')).status, 401);
    const ok = await post(`Bearer ${token}`);
    assert.equal(ok.status, 200);
    assert.match(await ok.text(), /serverInfo/);
  } finally {
    await new Promise<void>((r) => httpServer.close(() => r()));
  }
});
