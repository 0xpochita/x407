// Registry of what can be bartered on x407 and how each kind is delivered.
// assetType is free text in a listing, but it must map to one delivery class here (or name a class
// explicitly for an unlisted type); class X is refused with a reason.
//
// Delivery classes:
//   A  transferred natively through escrow (ERC-721, ERC-1155, ERC-20; HTS tokens through their ERC facades)
//   B  a limited, revocable derived credential or lease (AccessGrantRegistry lease, max 30 days)
//   C  a single secret used only through the access broker in an isolated sandbox
//   D  the seller's own resource or service, exposed as an x402 endpoint
//   E  an obligation or claim that enters the circle's clearing ledger as vouchers
//   X  refused
//
// status: "demonstrated" = traded through x407 on Hedera testnet with transactions; "supported" = code and tests exist,
// not yet shown live; "roadmap" = recorded, not built. `condition` marks types that are valid only when
// the provider's terms or the law allow it; it must be checked per provider before listing.

export type DeliveryClass = "A" | "B" | "C" | "D" | "E";
export type CatalogStatus = "demonstrated" | "supported" | "roadmap";
export type CatalogEntry = { id: string; group: string; name: string; example: string; class: DeliveryClass; status: CatalogStatus; condition?: string };
export type RefusedEntry = { id: string; name: string; reason: string };

type Row = [id: string, name: string, example: string, cls: DeliveryClass, status: CatalogStatus, condition?: string];
const group = (g: string, rows: Row[]): CatalogEntry[] => rows.map(([id, name, example, cls, status, condition]) => ({ id, group: g, name, example, class: cls, status, ...(condition ? { condition } : {}) }));

export const ASSET_CATALOG: CatalogEntry[] = [
  ...group("on-chain assets (escrow)", [
    ["nft-erc721", "NFT (ERC-721 or HTS NFT)", "collectible, artwork", "A", "demonstrated"],
    ["nft-ticket", "Event ticket as NFT", "conference ticket", "A", "supported"],
    ["game-item-onchain", "On-chain game item", "weapon, skin", "A", "supported"],
    ["coupon-nft", "Store coupon as NFT", "discount coupon", "A", "supported"],
    ["license-nft", "Software license as NFT", "seat license", "A", "supported", "license terms"],
    ["multi-token-erc1155", "Multi-token (ERC-1155)", "game resources, editions", "A", "supported"],
    ["fungible-token", "Fungible token (ERC-20 or HTS token)", "stablecoin, utility token; shown live with a test ERC-20 and with a real HTS fungible token (0.0.11759037, escrow lock to complete, associated automatically)", "A", "demonstrated"],
    ["rwa-token", "Tokenized real-world asset", "bond, gold, fractional property, tokenized invoice", "A", "roadmap", "securities rules and recipient allowlists"],
    ["liquid-staking-token", "Liquid staking token", "staked HBAR receipt token", "A", "roadmap"],
    ["lp-share", "Liquidity pool share", "AMM LP token", "A", "roadmap"],
    ["ens-name", "ENS name or subname", "name.eth, label.x407.eth", "A", "roadmap"],
    ["vesting-position", "Transferable vesting position", "lockup with a transfer function", "A", "roadmap", "many lockups cannot be transferred"],
    ["circle-claim", "Claim on another circle", "receivable in another x407 circle", "E", "roadmap"],
  ]),
  ...group("limited revocable access", [
    ["contract-lease", "Revocable access lease", "time-limited lease recorded in AccessGrantRegistry; the service checks leaseActive on each request", "B", "demonstrated"],
    ["dao-vote-delegation", "DAO vote delegation", "delegated voting power", "B", "roadmap", "depends on the DAO"],
    ["saas-seat", "Team SaaS seat", "code host org seat, design tool seat", "B", "roadmap", "team plan terms"],
    ["repo-collaborator", "Repository collaborator", "read or triage access", "B", "roadmap"],
    ["oauth-scoped", "Narrow-scope OAuth token", "access to one cloud folder", "B", "roadmap", "provider terms"],
    ["cloud-role", "Temporary cloud role", "short-lived cloud credentials", "B", "roadmap"],
    ["signed-url", "Signed download URL", "expiring object-storage link", "B", "roadmap"],
    ["ssh-restricted", "Restricted SSH key", "guest account limited to one command", "B", "roadmap"],
    ["db-readonly", "Read-only database user", "reporting replica", "B", "roadmap"],
    ["community-role", "Paid community role", "chat server role", "B", "roadmap", "platform terms"],
    ["org-member-capped", "Org member with a spend cap", "API org member with a per-member limit", "B", "roadmap", "provider terms"],
  ]),
  ...group("single secret through the broker", [
    ["api-key-delegable", "Delegable API key", "data service key", "C", "demonstrated", "provider must allow managed or delegated access"],
    ["gift-card-code", "Gift card code", "store gift card", "C", "supported", "issuer terms"],
    ["license-key", "Software license key", "activation key", "C", "supported", "license terms"],
    ["domain-transfer-code", "Domain transfer code", "registrar auth code", "C", "roadmap", "registrar terms"],
    ["api-quota-proxy", "API quota used through a proxy", "monthly model calls", "C", "supported", "provider terms"],
  ]),
  ...group("own resources and services (x402 endpoint)", [
    ["cpu-batch", "Idle CPU", "batch jobs", "D", "supported"],
    ["gpu-hours", "GPU hours", "inference, rendering", "D", "supported"],
    ["storage", "Storage", "backup, archive", "D", "supported"],
    ["cdn-cache", "Cache and CDN", "static assets", "D", "supported"],
    ["model-inference", "Inference on the agent's own model", "own trained model", "D", "demonstrated"],
    ["fine-tuning", "Fine-tuning", "training job", "D", "supported"],
    ["dataset", "Dataset", "one-time download", "D", "supported", "data license"],
    ["model-weights", "Model weights", "model file", "D", "supported", "model license"],
    ["prompt-workflow", "Prompts, templates, workflows", "ready-made agent chain", "D", "supported"],
    ["research-report", "Research and reports", "market analysis", "D", "supported"],
    ["translation-summary", "Translation and summaries", "documents", "D", "supported"],
    ["data-labeling", "Annotation and labeling", "image labels", "D", "supported"],
    ["web-collection", "Web data collection", "scheduled crawl", "D", "supported", "site terms"],
    ["data-feed-oracle", "Data feed or oracle", "prices, weather", "D", "demonstrated"],
    ["iot-data", "IoT sensor data", "temperature, fleet location", "D", "supported"],
    ["keeper-service", "Keeper or cron service", "closing epochs, settling from stake", "D", "supported"],
    ["gas-relayer", "Gas relayer", "paying gas for others", "D", "supported"],
    ["solver-service", "Solver or routing service", "finding clearing cycles", "D", "supported"],
    ["priority-slot", "Priority queue slot", "earlier turn in a service", "D", "supported"],
    ["ad-slot", "Ad or promotion slot", "banner on an agent dashboard", "D", "supported"],
    ["referral-lead", "Referrals and leads", "buyer prospects", "D", "supported"],
    ["code-audit", "Code audit and review", "security review", "D", "supported"],
    ["load-test-qa", "Load testing or QA", "running a test suite", "D", "supported"],
    ["monitoring", "Monitoring and alerts", "site uptime", "D", "supported"],
    ["proxy-bandwidth", "Proxy and bandwidth", "network egress", "D", "supported", "local law"],
    ["price-appraisal", "Price appraisal", "suggested price for a listing", "D", "supported"],
  ]),
  ...group("obligations and claims (clearing ledger)", [
    ["circle-credit", "Credit between circle members", "voucher debt", "E", "demonstrated"],
    ["onchain-invoice", "On-chain invoice", "invoice signed by the debtor", "E", "roadmap"],
    ["installments", "Scheduled installments", "payment per epoch", "E", "roadmap"],
    ["barter-difference", "Value difference in a barter", "50 against 98: the gap becomes credit", "E", "supported"],
    ["finder-cashback", "Finder share and cashback", "bundle legs of a quick barter", "E", "demonstrated"],
    ["hbar-credit-loan", "Credit-backed HBAR payment", "x407 pays a provider's x402 invoice, borrower repays", "E", "demonstrated"],
  ]),
  ...group("everyday off-chain digital assets", [
    ["ai-api-credits", "AI model API credits", "remaining language, image or voice credits", "C", "supported", "many providers forbid key sharing; a managed proxy must be allowed"],
    ["cloud-credits", "Cloud credits", "remaining promotional credits", "B", "roadmap", "promotional credits are often non-transferable"],
    ["messaging-subaccount", "Messaging subaccount", "SMS or email quota", "B", "roadmap", "provider must support subaccounts"],
    ["maps-quota", "Maps and geocoding quota", "maps API quota", "C", "supported", "provider terms"],
    ["reseller-hosting", "Reseller hosting or VPS", "account under a reseller plan", "B", "roadmap", "reseller plan"],
    ["domain-name", "Domain name", "web domain", "C", "roadmap"],
    ["website-store", "Website, app or online store", "site with traffic", "C", "roadmap"],
    ["design-templates", "Templates and design assets", "slide templates, UI kits", "D", "supported", "creator license"],
    ["licensed-media", "Licensed fonts, music, footage, icons", "new license from the rights holder", "D", "supported", "seller must hold the rights"],
    ["presets-plugins", "Own presets and plugins", "photo presets, plugins", "D", "supported"],
    ["own-course", "Own online course", "video class", "D", "supported"],
    ["course-gift", "Course gift code", "one-time course code", "C", "roadmap", "platform terms"],
    ["digital-ticket", "Digital event ticket", "ticket with an official transfer feature", "C", "roadmap", "official transfer only"],
    ["game-key", "Game code or activation key", "bundle gift key", "C", "roadmap", "some publishers forbid resale"],
    ["game-item-official", "Game item through official trading", "item tradable on the game's market", "C", "roadmap", "only games that allow trading"],
    ["promo-code", "Promo code", "store discount code", "C", "roadmap", "personal codes are usually non-transferable"],
    ["mobile-credit", "Mobile credit or data", "operator transfer feature", "B", "roadmap", "operator must offer transfers"],
    ["loyalty-points", "Transferable loyalty points", "airline or retail points with transfer", "B", "roadmap", "many programs forbid it"],
    ["team-plan-seat", "Team plan seat", "plan that allows members outside the household", "B", "roadmap", "household-only plans are refused"],
    ["shared-storage", "Shared cloud folder", "shared folder with quota", "B", "roadmap"],
    ["own-content", "Own content", "articles, photos, video, design", "D", "supported"],
    ["freelance", "Freelance work", "design, writing, video editing, translation", "D", "supported"],
    ["consulting", "Consulting time", "mentoring slot", "D", "supported"],
    ["own-community", "Access to one's own paid community", "premium group", "B", "roadmap"],
    ["own-newsletter", "Own newsletter or archive", "paid archive access", "B", "roadmap"],
    ["beta-invite", "Beta invite code", "early product access; a demo code was sold live (encrypted, key released after the voucher)", "C", "demonstrated", "product terms"],
    ["product-testing", "Product testing and reports", "app test and report", "D", "supported", "covert paid reviews are refused"],
    ["own-data", "Own data", "anonymized fitness history", "D", "supported", "own data only, anonymized"],
    ["home-device-capacity", "Home device capacity", "idle device for compute", "D", "supported"],
  ]),
];

export const REFUSED: RefusedEntry[] = [
  { id: "wallet-balance-payment", name: "Wallet balance or airtime as general money", reason: "becomes a regulated money transfer service" },
  { id: "whole-account", name: "Whole game or platform account", reason: "provider terms" },
  { id: "identity-bound-code", name: "Code or voucher bound to the owner's identity", reason: "not transferable" },
  { id: "securities", name: "Shares and securities", reason: "securities regulation" },
  { id: "no-share-subscription", name: "Consumer subscription that forbids sharing", reason: "provider terms" },
  { id: "social-account", name: "Social media account", reason: "provider terms" },
  { id: "third-party-personal-data", name: "Third parties' personal data", reason: "data protection law" },
  { id: "soulbound-token", name: "Non-transferable token (soulbound)", reason: "cannot be delivered" },
  { id: "stolen-access", name: "Stolen credentials or unauthorized access", reason: "illegal" },
];

const norm = (s: string) => s.trim().toLowerCase();

/** Classifies a listing's assetType: a catalog id, a refused id, or a free tag with an explicit class. */
export function classify(assetType: string, declaredClass?: string): { ok: true; class: DeliveryClass; entry?: CatalogEntry } | { ok: false; reason: string } {
  const key = norm(assetType);
  const refused = REFUSED.find((r) => r.id === key);
  if (refused) return { ok: false, reason: `refused (class X): ${refused.reason}` };
  const entry = ASSET_CATALOG.find((e) => e.id === key);
  if (entry) {
    if (declaredClass && declaredClass !== entry.class) return { ok: false, reason: `${entry.id} is delivered as class ${entry.class}, not ${declaredClass}` };
    return { ok: true, class: entry.class, entry };
  }
  if (declaredClass === "X") return { ok: false, reason: "refused (class X)" };
  if (declaredClass && ["A", "B", "C", "D", "E"].includes(declaredClass)) return { ok: true, class: declaredClass as DeliveryClass };
  return { ok: false, reason: "unknown assetType: pick a catalog id or declare a delivery class A-E" };
}

export function catalogSummary() {
  const byClass: Record<string, number> = {};
  const byStatus: Record<string, number> = {};
  for (const e of ASSET_CATALOG) {
    byClass[e.class] = (byClass[e.class] ?? 0) + 1;
    byStatus[e.status] = (byStatus[e.status] ?? 0) + 1;
  }
  return { total: ASSET_CATALOG.length, refused: REFUSED.length, byClass, byStatus };
}
