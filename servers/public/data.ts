/**
 * Curated PUBLIC, non-sensitive knowledge for the Public/Education MCP server: generic Web3 education plus public
 * facts about Steyble. API facts come from `shared/platformCatalog.ts`. No internal data, no secrets.
 */
import { AUTH, COMMERCIAL_MODEL, CONTACT_URL, LIVE_SERVICES, SELF_SERVE_SERVICES, SERVICES, API_DOCS_URL, WEBHOOK_SIGNATURE } from '../../shared/platformCatalog.js';

export const EDUCATION: Record<string, string> = {
  mpc: `Multi-Party Computation (MPC) wallets split a private key into shares held by different parties so the full key never exists in one place. A threshold scheme like 2-of-3 means any 2 of the 3 shares can jointly produce a signature, while a single compromised share reveals nothing. A common layout is a device share, a server share and an encrypted recovery share. Benefits: no single point of failure, no seed phrase to lose, and policy-gated signing. (General education: Steyble does not offer MPC custody as a product.)`,
  'threshold-signing': `Threshold ECDSA lets N parties produce a valid ECDSA signature without ever reconstructing the private key. The parties run a signing ceremony; if the threshold (e.g. 2) participates, a signature is produced. Security proofs require zero-knowledge range proofs to stop a malicious party from learning another's share.`,
  'key-refresh': `Proactive key refresh re-randomizes the key shares without changing the public key or wallet address. Even if an attacker slowly collects shares over time, refreshed shares from before the refresh are useless. The sum of refresh deltas is zero, so the underlying key is preserved.`,
  'account-abstraction': `ERC-4337 account abstraction lets a smart contract act as a wallet, enabling gas sponsorship (paymasters), batched transactions, and custom validation. An MPC signer can sign the UserOperation, combining MPC security with AA UX.`,
  custody: `Custody is how keys and signing authority are managed. Self-custody means the user controls keys; institutional custody adds policy engines, approval workflows, and audit trails. A good custody layer is provider-agnostic (swap MPC providers without rewriting the app) and produces compliance evidence automatically.`,
  'unsigned-transactions': `An API that returns unsigned transactions builds the calldata (to, data, value, gas) and leaves signing to the user's own wallet. The service never sees a private key, so it cannot move funds on its own, and the user approves every transaction in a wallet they trust. This is how the Steyble API's build actions work.`,
};

export const POLICY_ENGINE = `A transaction policy engine evaluates every signing request against rules BEFORE a signature is produced. Common rule types:
- Spending limits (per-tx, daily, monthly)
- Address whitelists / blacklists
- Chain restrictions
- Gas caps
- Time-of-day restrictions
- Multi-approval thresholds (large transfers require N approvers)
The engine returns ALLOW, DENY, or QUEUE-FOR-APPROVAL. No transaction is signed unless the policy allows it — and automated agents can never satisfy an approval on their own.`;

const liveTitles = LIVE_SERVICES.filter((s) => s.id !== 'dca').map((s) => s.title.toLowerCase());

export const PUBLIC_FAQ: Array<{ q: string; a: string; tags: string[] }> = [
  {
    q: 'What is Steyble?',
    a: `A multi-chain crypto app and a B2B API. Through one key at api.steyble.com/v1 a business gets ${liveTitles.join(', ')}.`,
    tags: ['overview', 'services'],
  },
  {
    q: 'How do I get an API key?',
    a: `${AUTH.howToGet} The keys cover ${SELF_SERVE_SERVICES.join(', ')}; other services are enabled on request (${CONTACT_URL}). Keep the key on your server.`,
    tags: ['api', 'keys', 'sandbox', 'signup', 'self-serve'],
  },
  { q: 'What does it cost?', a: COMMERCIAL_MODEL, tags: ['pricing', 'fees', 'revenue share', 'partner'] },
  {
    q: 'Does Steyble hold my users\' funds or keys?',
    a: 'No. The API returns quotes and unsigned transactions; your users sign in their own wallets. The Steyble app\'s built-in wallet is self-custodial: the recovery phrase stays encrypted on the user\'s device.',
    tags: ['wallet', 'custody', 'security'],
  },
  {
    q: 'Which chains are supported?',
    a: 'EVM chains such as Ethereum, Base, Arbitrum and Polygon for swap, bridge and DeFi; Solana and Tron for bridge and balances; Solana swaps through tokenswap and graded trading cards through collectibles; Cardano data; Hyperliquid for perps, spot, staking and vaults. Payments settle in USDC/USDT on Base, Polygon and Arbitrum. Each service lists its own chains (for example GET /v1/bridge/chains).',
    tags: ['chains', 'networks'],
  },
  {
    q: 'Can an AI agent use Steyble?',
    a: 'Yes. Install @steyble/mcp-server (the Platform MCP) in Cursor, Claude, VS Code or any MCP client and every live API action is a tool: quotes, markets, balances, unsigned transactions. Without a key it still explains the API and how to get one.',
    tags: ['mcp', 'ai', 'agents', 'cursor', 'claude'],
  },
  {
    q: 'How are webhooks secured?',
    a: `Every delivery carries ${WEBHOOK_SIGNATURE.header}: ${WEBHOOK_SIGNATURE.format}. Verify it over the raw body before parsing, and dedupe on X-Webhook-Event-Id because delivery is at least once.`,
    tags: ['webhooks', 'security'],
  },
  {
    q: 'What is not offered?',
    a: `${SERVICES.filter((s) => s.status !== 'live').map((s) => s.title).join(', ')}: archived or deferred, so the API does not serve them.`,
    tags: ['cards', 'custody', 'nft', 'trading', 'vpn', 'p2p', 'equities', 'limitations'],
  },
  {
    q: 'Why would a request answer 451?',
    a: 'The service is not available in the caller\'s region. Some products are restricted by jurisdiction.',
    tags: ['errors', 'region', 'compliance'],
  },
  { q: 'Where is the API reference?', a: `${API_DOCS_URL} (no key needed).`, tags: ['docs', 'api', 'reference'] },
];
