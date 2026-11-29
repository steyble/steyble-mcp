import { z } from 'zod';
import { defineTool } from '../../shared/defineTool.js';
import type { McpConfig } from '../../shared/config.js';
import {
  API_BASE_URL,
  API_DOCS_URL,
  AUTH,
  COMMERCIAL_MODEL,
  CONTACT_URL,
  DASHBOARD_URL,
  PACKAGE_LIMIT_CODES,
  DEVELOPER_DOCS_URL,
  LIVE_SERVICES,
  RATE_LIMITS,
  RESPONSE_FORMAT,
  SELF_SERVE_SERVICES,
  SERVICES,
  SIGNUP_URL,
  SUPPORT_EMAIL,
  WEBHOOK_ENVELOPE_FIELDS,
  WEBHOOK_EVENTS,
  WEBHOOK_FAMILIES,
  WEBHOOK_HEADERS,
  WEBHOOK_REGISTRATION,
} from '../../shared/platformCatalog.js';
import { actionsOf, toolFor, wireRequest, type WireRequest } from '../platform/describe.js';
import { HINTS } from '../platform/tools.js';
import { FIELD_MISTAKES, REQUIRED_FIELDS, UNITS } from './data.js';

function json(value: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }] };
}

const PUBLIC_RO = {
  audience: 'public' as const,
  mutation: 'read-only' as const,
  environment: 'prod-safe' as const,
  requiresApproval: false,
  sensitivity: 'low' as const,
  auditRequired: false,
  rateLimitNeeded: true,
};

const allServices = SERVICES.map((s) => s.id) as [string, ...string[]];
const action = z.string().min(1).max(80).regex(/^[A-Za-z0-9][A-Za-z0-9/_-]*$/, 'an action name such as quote or exchange-quote');
const language = z.enum(['curl', 'typescript', 'python']);

const PLATFORM_MCP = 'Install @steyble/mcp-server (the Platform MCP) and an agent can call every exposed action as a tool.';

function serviceFacts(id: string) {
  const s = SERVICES.find((x) => x.id === id)!;
  if (s.status !== 'live') return { service: s.id, title: s.title, status: s.status, note: s.statusNote };
  const { exposed, notExposed } = actionsOf(s.id);
  return {
    service: s.id,
    title: s.title,
    status: s.status,
    providers: s.providers,
    summary: s.summary,
    units: UNITS[s.id],
    actions: exposed.map((e) => ({ action: e.action, mcpTool: e.tool, requiredFields: REQUIRED_FIELDS[`${s.id}/${e.action}`] })),
    notInMcp: notExposed,
  };
}

/** Why `service/action` has no example: not live, not exposed (with the reason), or unknown. */
function noExample(service: string, act: string) {
  const s = SERVICES.find((x) => x.id === service)!;
  if (s.status !== 'live') return { service, action: act, error: `${s.title} is not offered: ${s.statusNote}` };
  const { exposed, notExposed } = actionsOf(service);
  if (notExposed[act]) {
    return {
      service,
      action: act,
      note: `This action exists but has no MCP tool or generated example: ${notExposed[act]} See ${API_DOCS_URL}.`,
    };
  }
  return { service, action: act, error: `Unknown action for ${service}.`, validActions: exposed.map((e) => e.action), notInMcp: Object.keys(notExposed) };
}

function render(w: WireRequest, lang: 'curl' | 'typescript' | 'python'): string {
  const keyHeader = w.needsKey ? AUTH.header : null;
  const body = w.body !== undefined ? JSON.stringify(w.body, null, 2) : null;
  if (lang === 'curl') {
    const lines = [`curl -sS${w.method === 'POST' ? ' -X POST' : ''} '${w.url}'`];
    if (keyHeader) lines.push(`  -H "${keyHeader}: $STEYBLE_API_KEY"`);
    if (body) lines.push(`  -H 'content-type: application/json'`, `  -d '${JSON.stringify(w.body)}'`);
    return lines.join(' \\\n');
  }
  if (lang === 'python') {
    const headers = keyHeader ? `headers={"${keyHeader}": os.environ["STEYBLE_API_KEY"]}` : 'headers={}';
    const call = w.method === 'POST' ? `requests.post(\n    "${w.url}",\n    ${headers},\n    json=${pyLiteral(w.body)},\n    timeout=30,\n)` : `requests.get(\n    "${w.url}",\n    ${headers},\n    timeout=30,\n)`;
    return `import os, requests\n\nres = ${call}\ndata = res.json()\nif not res.ok:\n    raise RuntimeError(f"{res.status_code} {data.get('code')}: {data.get('error')}")\nprint(data["_platform"]["fee"])`;
  }
  const headers = [keyHeader ? `'${keyHeader}': process.env.STEYBLE_API_KEY!` : null, body ? `'content-type': 'application/json'` : null].filter(Boolean).join(', ');
  return [
    `const res = await fetch('${w.url}', {`,
    w.method === 'POST' ? `  method: 'POST',` : null,
    `  headers: { ${headers} },`,
    body ? `  body: JSON.stringify(${body.replace(/\n/g, '\n  ')}),` : null,
    `});`,
    `const data = await res.json();`,
    `if (!res.ok) throw new Error(\`\${res.status} \${data.code}: \${data.error}\`);`,
    `console.log(data._platform.fee); // what this call costs, and your share`,
  ]
    .filter((l) => l !== null)
    .join('\n');
}

function pyLiteral(v: unknown): string {
  return JSON.stringify(v, null, 4)
    .replace(/\n/g, '\n    ')
    .replace(/\btrue\b/g, 'True')
    .replace(/\bfalse\b/g, 'False')
    .replace(/\bnull\b/g, 'None');
}

async function example(service: string, act: string, lang: 'curl' | 'typescript' | 'python') {
  const t = toolFor(service, act);
  if (!t) return null;
  const w = await wireRequest(t.tool.name);
  return { w, mcpTool: t.tool.name, snippet: render(w, lang) };
}

const VERIFY_TS = `import { createHmac, timingSafeEqual } from 'node:crypto';

// rawBody: the exact bytes received, before JSON.parse.
export function verifySteybleWebhook(rawBody: string, signatureHeader: string | null, secret: string): boolean {
  if (!signatureHeader?.startsWith('sha256=')) return false;
  const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
  const got = signatureHeader.slice('sha256='.length);
  return got.length === expected.length && timingSafeEqual(Buffer.from(got), Buffer.from(expected));
}`;

const VERIFY_PY = `import hmac, hashlib

def verify_steyble_webhook(raw_body: bytes, signature_header: str | None, secret: str) -> bool:
    if not signature_header or not signature_header.startswith("sha256="):
        return False
    expected = hmac.new(secret.encode(), raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(signature_header[len("sha256="):], expected)`;

export function buildDeveloperTools(_config: McpConfig) {
  const apiDocs = defineTool({
    name: 'get_api_docs',
    title: 'Get API Docs',
    description:
      'The Steyble Global API: base URL, auth, response and error format, rate limits, the commercial model, and every service with its actions, units, required fields and matching Platform MCP tool. Pass a service for its detail.',
    classification: PUBLIC_RO,
    inputSchema: { service: z.enum(allServices).optional() },
    handler: (input) => {
      if (input.service) return json(serviceFacts(input.service));
      return json({
        baseUrl: API_BASE_URL,
        request: `{GET|POST} ${API_BASE_URL}/{service}/{action}, JSON body on POST`,
        auth: { header: AUTH.header, sandbox: `${AUTH.sandboxPrefix}…`, live: `${AUTH.livePrefix}…`, keyless: AUTH.keyless, howToGet: AUTH.howToGet, signup: SIGNUP_URL, dashboard: DASHBOARD_URL },
        response: RESPONSE_FORMAT,
        rateLimits: RATE_LIMITS,
        packageLimits: { codes: PACKAGE_LIMIT_CODES, upgrade: DASHBOARD_URL },
        commercialModel: COMMERCIAL_MODEL,
        services: LIVE_SERVICES.map((s) => ({ service: s.id, title: s.title, providers: s.providers, summary: s.summary, selfServe: s.selfServe === true })),
        notOffered: SERVICES.filter((s) => s.status !== 'live').map((s) => ({ service: s.id, status: s.status, note: s.statusNote })),
        docs: { reference: API_DOCS_URL, guide: DEVELOPER_DOCS_URL, support: SUPPORT_EMAIL },
        mcp: PLATFORM_MCP,
      });
    },
  });

  const apiExample = defineTool({
    name: 'generate_api_example',
    title: 'Generate API Example',
    description:
      'A working request for a service action, as curl, TypeScript (fetch) and Python: the same request the Platform MCP tool sends, with real token addresses and units. Copy, set STEYBLE_API_KEY, run.',
    classification: PUBLIC_RO,
    inputSchema: { service: z.enum(allServices), action },
    handler: async (input) => {
      const ex = await example(input.service, input.action, 'curl');
      if (!ex) return json(noExample(input.service, input.action));
      return json({
        endpoint: `${ex.w.method} ${ex.w.url}`,
        body: ex.w.body,
        units: UNITS[input.service],
        requiredFields: REQUIRED_FIELDS[`${input.service}/${input.action}`],
        curl: ex.snippet,
        typescript: render(ex.w, 'typescript'),
        python: render(ex.w, 'python'),
        mcpTool: ex.mcpTool,
        sandbox: `With a ${AUTH.sandboxPrefix} key the API answers with fixtures and charges nothing.`,
      });
    },
  });

  const validateRequest = defineTool({
    name: 'validate_api_request',
    title: 'Validate API Request',
    description:
      'Check a planned request before sending it: the service is live, the action exists, the method is right, required fields are present, no field name the API ignores, and amounts are in the right units. No network call.',
    classification: PUBLIC_RO,
    inputSchema: {
      service: z.enum(allServices),
      action,
      method: z.enum(['GET', 'POST']).optional(),
      fields: z.record(z.unknown()).optional().describe('The JSON body (POST) or query parameters (GET) you plan to send.'),
    },
    handler: async (input) => {
      const issues: string[] = [];
      const warnings: string[] = [];
      const key = `${input.service}/${input.action}`;
      const t = toolFor(input.service, input.action);
      if (!t) return json({ ok: false, ...noExample(input.service, input.action) });
      const w = await wireRequest(t.tool.name);
      if (input.method && input.method !== w.method) issues.push(`Send ${key} as ${w.method}, not ${input.method}.`);
      const fields = input.fields ?? {};
      for (const f of REQUIRED_FIELDS[key] ?? []) if (!(f in fields)) issues.push(`Missing required field: ${f}`);
      for (const [wrong, right] of Object.entries(FIELD_MISTAKES[input.service] ?? {})) {
        if (wrong in fields) issues.push(`The API does not read "${wrong}" here: use ${right}. Unknown fields are dropped silently.`);
      }
      for (const f of ['amount', 'fromAmount']) {
        const v = fields[f];
        if ((input.service === 'swap' || (input.service === 'bridge' && !input.action.startsWith('exchange'))) && v !== undefined && !/^[0-9]+$/.test(String(v))) {
          issues.push(`${f} must be an integer string in the token's smallest unit, got ${JSON.stringify(v)}.`);
        }
      }
      for (const f of ['fromToken', 'toToken', 'tokenAddress']) {
        const v = fields[f];
        if (input.service === 'swap' && typeof v === 'string' && !/^0x[0-9a-fA-F]{40}$/.test(v)) {
          issues.push(`${f} must be a 0x token address, got "${v}". Find it with steyble_swap_tokens or GET /v1/swap/tokens?chainId=….`);
        }
      }
      const exampleFields = Object.keys((w.body as Record<string, unknown> | undefined) ?? Object.fromEntries(new URL(w.url).searchParams));
      const unfamiliar = Object.keys(fields).filter((f) => !exampleFields.includes(f) && !(f in (FIELD_MISTAKES[input.service] ?? {})));
      if (unfamiliar.length) warnings.push(`Not in the reference request (check the spelling, or that the field is optional): ${unfamiliar.join(', ')}`);
      return json({
        ok: issues.length === 0,
        endpoint: `${w.method} ${API_BASE_URL}/${key}`,
        requiredFields: REQUIRED_FIELDS[key],
        units: UNITS[input.service],
        issues,
        warnings,
        reference: w.body ?? Object.fromEntries(new URL(w.url).searchParams),
      });
    },
  });

  const sdkSnippet = defineTool({
    name: 'generate_sdk_snippet',
    title: 'Generate SDK Snippet',
    description: 'One service action as a TypeScript, Python or curl snippet, with error handling and the fee read from _platform.fee.',
    classification: PUBLIC_RO,
    inputSchema: { service: z.enum(allServices), action, language: language.optional() },
    handler: async (input) => {
      const lang = input.language ?? 'typescript';
      const ex = await example(input.service, input.action, lang);
      if (!ex) return json(noExample(input.service, input.action));
      return json({ language: lang, snippet: ex.snippet, units: UNITS[input.service] });
    },
  });

  const webhookEvent = defineTool({
    name: 'explain_webhook_event',
    title: 'Explain Webhook Event',
    description:
      'Steyble webhooks: the 44 event types, the signed envelope, delivery headers and retries, how to register a hook, and signature verification code. Pass an event (e.g. order.filled) for that event.',
    classification: PUBLIC_RO,
    inputSchema: { event: z.string().max(60).optional() },
    handler: (input) => {
      const common = {
        envelope: { fields: WEBHOOK_ENVELOPE_FIELDS, note: 'data is the record the event is about; its fields depend on the event.' },
        headers: WEBHOOK_HEADERS,
        registration: WEBHOOK_REGISTRATION,
        verify: { typescript: VERIFY_TS, python: VERIFY_PY, rules: 'Verify over the raw body before parsing, reject a body timestamp you consider too old, dedupe on X-Webhook-Event-Id.' },
      };
      if (input.event) {
        const known = (WEBHOOK_EVENTS as readonly string[]).includes(input.event);
        if (!known) return json({ event: input.event, error: 'Unknown event.', events: WEBHOOK_EVENTS });
        const family = input.event.split('.')[0];
        return json({ event: input.event, family, meaning: WEBHOOK_FAMILIES[family], ...common });
      }
      const byFamily: Record<string, string[]> = {};
      for (const e of WEBHOOK_EVENTS) (byFamily[e.split('.')[0]] ??= []).push(e);
      return json({
        events: Object.entries(byFamily).map(([family, events]) => ({ family, meaning: WEBHOOK_FAMILIES[family], events })),
        ...common,
      });
    },
  });

  const integrationGuide = defineTool({
    name: 'get_integration_guide',
    title: 'Get Integration Guide',
    description: 'Step-by-step plan to integrate a Steyble service, from a sandbox key to live traffic and revenue share.',
    classification: PUBLIC_RO,
    inputSchema: { service: z.enum(allServices).optional() },
    handler: async (input) => {
      const svc = input.service ?? 'swap';
      const facts = serviceFacts(svc);
      if (facts.status !== 'live') return json(facts);
      const first = (facts.actions ?? []).find((a) => /quote/.test(a.action)) ?? facts.actions?.[0];
      const ex = first ? await example(svc, first.action, 'curl') : null;
      return json({
        service: svc,
        steps: [
          `Sign up at ${SIGNUP_URL} and confirm your email: a sandbox key (${AUTH.sandboxPrefix}…, fixture answers, free) and a Free live key (${AUTH.livePrefix}…) arrive at once, shown once.`,
          SELF_SERVE_SERVICES.includes(svc)
            ? `${svc} is in every self-serve key.`
            : `${svc} is not in a self-serve key (those cover ${SELF_SERVE_SERVICES.join(', ')}): ask for it at ${CONTACT_URL}.`,
          'Keep the key on your server (an env var). Never ship it to a browser or app bundle; call Steyble from your backend.',
          `Check the API is up: GET ${API_BASE_URL}/health (no key).`,
          first ? `Make the first call: ${first.action}${ex ? ` (${ex.w.method} ${ex.w.url})` : ''}. Units: ${UNITS[svc] ?? 'see the docs'}` : 'Read the service actions with get_api_docs.',
          'Read _platform.fee on every answer: it is the fee your user pays and your share of it.',
          'Transactions come back unsigned. Your user signs them in their own wallet; Steyble never holds their keys.',
          `Register a webhook (POST ${API_BASE_URL}/webhooks) for settlement events; explain_webhook_event has the verification code.`,
          `Handle errors by code: 400 input, 401 key, 403 service not enabled (FORBIDDEN_SERVICE, KEY_MISCONFIGURED, FEATURE_DISABLED), 410 retired, 429 back off (Retry-After; a package limit adds code and upgrade: ${Object.keys(PACKAGE_LIMIT_CODES).join(', ')}), 451 region.`,
          `Go live: swap the sandbox key for the live key (live keys need two-factor sign-in on ${DASHBOARD_URL}). The Free package has no fee; your share of your users' fees is paid on every package.`,
        ],
        actions: facts.actions,
        firstRequest: ex?.snippet,
        mcp: PLATFORM_MCP,
      });
    },
  });

  const troubleshoot = defineTool({
    name: 'troubleshoot_integration_error',
    title: 'Troubleshoot Integration Error',
    description: 'Turn an HTTP status, an error code or an error message from the Steyble API into its likely cause and the fix.',
    classification: PUBLIC_RO,
    inputSchema: { status: z.coerce.number().int().min(0).max(599).optional(), message: z.string().max(400).optional() },
    handler: (input) => {
      const m = input.message ?? '';
      const fromMessage =
        /api.?key|unauthor|invalid key|x-api-key/i.test(m) ? 401
          : /not enabled|forbidden|entitle/i.test(m) ? 403
            : /region|jurisdiction|geo/i.test(m) ? 451
              : /rate|too many|quota/i.test(m) ? 429
                : /disabled|retired|archived|gone/i.test(m) ? 410
                  : /available_actions|unknown action|invalid|required|expected/i.test(m) ? 400
                    : undefined;
      const status = input.status ?? fromMessage;
      const specific: string[] = [];
      if (/expected.*string.*number|expected.*number.*string|invalid_type/i.test(m)) specific.push('A field has the wrong JSON type: chainId is a number; amounts and sizes are strings.');
      if (/fromChain|fromAmount/i.test(m)) specific.push('Bridge reads fromChain/toChain/fromAmount (smallest units), not fromChainId/amount.');
      if (/0x|address/i.test(m)) specific.push('Token and wallet fields take 0x addresses (40 hex characters), not symbols.');
      return json({
        status,
        cause: status !== undefined ? (HINTS[status] ?? (status >= 500 ? 'Steyble or its provider failed. Retry idempotent reads with backoff; send the requestId to support if it persists.' : undefined)) : undefined,
        specific,
        everyStatus: HINTS,
        support: `${SUPPORT_EMAIL} with the X-Request-Id header or _platform.requestId of the failing call.`,
      });
    },
  });

  return [apiDocs, apiExample, validateRequest, sdkSnippet, webhookEvent, integrationGuide, troubleshoot];
}
