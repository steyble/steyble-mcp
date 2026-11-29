/**
 * Output sanitization: secret scanning, field masking, and size capping.
 * Fail-closed: if scanning throws, the caller must withhold the output.
 */

const MAX_OUTPUT_CHARS = 60_000;

// Patterns for key-like / secret material. Conservative but high-signal.
const SECRET_PATTERNS: Array<{ name: string; re: RegExp }> = [
  { name: 'steyble-live-key', re: /\b(?:sk|b2b)_live_[A-Za-z0-9]{16,}\b/g },
  { name: 'evm-private-key', re: /\b0x[0-9a-fA-F]{64}\b/g },
  { name: 'jwt', re: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g },
  { name: 'pem-block', re: /-----BEGIN[A-Z ]*PRIVATE KEY-----[\s\S]*?-----END[A-Z ]*PRIVATE KEY-----/g },
  { name: 'service-role', re: /\b(?:[A-Z0-9]+_)*SERVICE_ROLE[_A-Z]*\s*[:=]\s*\S+/gi },
  { name: 'backend-secret', re: /\bsb_secret_[A-Za-z0-9]{8,}\b/g },
  { name: 'share-encryption-key', re: /MPC_SHARE_ENCRYPTION_KEY\s*[:=]\s*\S+/gi },
  // 12+ word lowercase sequence → likely a mnemonic
  { name: 'mnemonic', re: /\b(?:[a-z]{3,10}\s+){11,}[a-z]{3,10}\b/g },
];

export interface SanitizeResult {
  text: string;
  redactionCount: number;
  incidents: string[];
}

export function scanAndRedact(input: string): SanitizeResult {
  return redactWith(input, SECRET_PATTERNS);
}

export function maskEmail(email: string): string {
  return email.replace(
    /([A-Za-z0-9._%+-])[A-Za-z0-9._%+-]*@([A-Za-z0-9])[A-Za-z0-9.-]*(\.[A-Za-z]{2,})/g,
    '$1***@$2***$3',
  );
}

export function maskWalletAddress(text: string): string {
  return text.replace(/\b0x[0-9a-fA-F]{40}\b/g, (m) => `${m.slice(0, 6)}…${m.slice(-4)}`);
}

/**
 * Market data (JSON from the Steyble API) carries 32-byte identifiers an agent must pass back, such as Polymarket
 * `conditionId`s and transaction hashes, and long prose that the generic mnemonic rule mistakes for a seed phrase
 * (on 100 live Polymarket events: 3,051 ids and 246 description fragments). This profile keeps a 32-byte value
 * only under a JSON key ending in `id` or `hash`, and treats a JSON string as a mnemonic only when the whole value
 * is 12–24 lowercase words, the shape a leaked phrase takes. Every other pattern applies unchanged.
 */
const MARKET_DATA_PATTERNS: Array<{ name: string; re: RegExp }> = SECRET_PATTERNS.map((p) => {
  if (p.name === 'evm-private-key') {
    return { name: p.name, re: /(?<!"[A-Za-z0-9_]*(?:id|ID|Id|hash|Hash)"\s*:\s*")\b0x[0-9a-fA-F]{64}\b/g };
  }
  if (p.name === 'mnemonic') {
    return { name: p.name, re: /"(?:[a-z]{3,10} ){11,23}[a-z]{3,10}"/g };
  }
  return p;
});

function redactWith(input: string, patterns: Array<{ name: string; re: RegExp }>): SanitizeResult {
  let text = input;
  let redactionCount = 0;
  const incidents: string[] = [];
  for (const { name, re } of patterns) {
    text = text.replace(re, (m) => {
      redactionCount++;
      if (!incidents.includes(name)) incidents.push(name);
      return m.startsWith('"') ? '"[REDACTED]"' : '[REDACTED]';
    });
  }
  return { text, redactionCount, incidents };
}

/**
 * Full sanitization pipeline applied to every tool output.
 * Order: secret scan → email mask → size cap. Wallet masking and the market-data profile are opt-in per tool.
 */
export function sanitizeOutput(
  input: string,
  opts: { maskWallets?: boolean; marketData?: boolean } = {},
): SanitizeResult {
  const scanned = opts.marketData ? redactWith(input, MARKET_DATA_PATTERNS) : scanAndRedact(input);
  let text = maskEmail(scanned.text);
  if (opts.maskWallets) text = maskWalletAddress(text);
  if (text.length > MAX_OUTPUT_CHARS) {
    text = text.slice(0, MAX_OUTPUT_CHARS) + '\n…[truncated]';
  }
  return { text, redactionCount: scanned.redactionCount, incidents: scanned.incidents };
}
