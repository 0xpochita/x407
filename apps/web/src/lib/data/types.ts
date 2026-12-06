// Client-safe types and helpers for the data layer (no server imports here).
import { publicAgent, type Agent, type Decision, type LedgerEntry } from "../mock";

export type CircleOverview = {
  chainId: number;
  decimals: number;
  circle: string;
  token: string;
  params: { limitBps: number; growthBps: number; feeBps: number; cap: string };
  reserveFund: string;
  admission: "open" | "gated";
  members: number;
  genesis: number;
  windows: { open: number; clearing: number; payment: number };
  currentEpoch: number;
  phase: string;
};

export type CircleMember = {
  address: string;
  hederaAccount?: string;
  status: "None" | "Pending" | "Active" | "Suspended";
  settledHistory: string;
  stake: string;
  creditLimit: string;
  exposure: string;
  headroom: string;
};

export type CircleEpochTotals = {
  gross: string;
  cleared: string;
  paid: string;
  slashed: string;
  fromReserve: string;
  shortfall: string;
  remaining: string;
  clearedRatio: number | null;
};

export type CircleEpochSummary = CircleEpochTotals & {
  epoch: number;
  phase: string;
};

export type CircleEpochReport = {
  epoch: number;
  phase: string;
  totals: CircleEpochTotals;
  members: { address: string; status: number; owes: string; owed: string; netPosition: string }[];
  edges: { debtor: string; creditor: string; cumulative: string; cleared: string; paid: string; remaining: string; nonce: number }[];
  losses: { debtor: string; creditor: string; amount: string }[];
  cycles: { solver: string; members: string[]; amount: string; txHash: string }[];
};

export type CircleListing = {
  id: string;
  seller: string;
  offer: string;
  assetType: string;
  assetClass: "A" | "B" | "C" | "D" | "E";
  want: string;
  value: string;
  terms: string;
  expiresAt: number;
  discountBps: number;
  acceptPayment: "barter" | "credit" | "both";
  discoverable: boolean;
  nonce: number;
  cashbackBps?: number;
  searchShareBps?: number;
  signature: string;
};

export type CircleMatch = {
  size: number;
  listings: string[];
  legs: { debtor: string; creditor: string; amount: string }[];
};

export type CircleDeal = {
  id: string;
  seller: string;
  buyer: string;
  assetClass: "A" | "B" | "C" | "D" | "E";
  assetType: string;
  price: string;
  finder?: string;
  amount?: string;
  schedule?: string;
  deliveredAt?: number;
  handedOver: boolean;
  disputed: boolean;
  disputeReason?: string;
  bundle?: { termsHash: string; txHash: string };
  waitingFor?: string | null;
  listing?: CircleListing;
};

export type CircleAssetCatalogEntry = {
  id: string;
  group: string;
  name: string;
  example: string;
  class: "A" | "B" | "C" | "D" | "E";
  status: "demonstrated" | "supported" | "roadmap";
  condition?: string;
};

export type CircleAssetTypes = {
  summary: { total: number; refused: number; byClass: Record<string, number>; byStatus: Record<string, number> };
  classes: Record<string, string>;
  entries: CircleAssetCatalogEntry[];
};

export type CircleSnapshot = {
  overview: CircleOverview | null;
  members: CircleMember[];
  epochs: CircleEpochSummary[];
  report: CircleEpochReport | null;
  /** Preloaded epoch reports keyed by epoch number (e.g. featured organic epoch 207 alongside latest cleared). */
  reports?: Record<number, CircleEpochReport>;
  listings: CircleListing[];
  matches: CircleMatch[];
  deals?: CircleDeal[];
  disputeWindow?: number;
  bundles?: string;
  assetTypes: CircleAssetTypes;
};

export type Snapshot = {
  mode: "mock" | "live";
  agents: Agent[];
  ledger: LedgerEntry[];
  decisions: Decision[];
  epoch: { id: number; openedAt: string; dueAt: string };
  balance: number;
  hcsFees: number;
  /** Live mode: x407 endpoints as read from its ENS records. */
  selfEndpoints?: { web?: string; mcp?: string; a2a?: string };
  /** Live mode: x407 identity records as read from ENS. */
  selfIdentity?: SelfIdentity;
  /** Fee quoted for the next loan (F10.1). */
  feeHbar: number;
  avgScoreHistory: number[];
  now: string;
  hcsTopic: string;
  /** Live mode only: raw HCS message per ledger entry id. */
  messages?: Record<string, unknown>;
  erc8004: { registry: string; chain: string; agentId: number | null };
  /** Live mode only: on-chain circle state, signed listings/matches, and asset catalog. */
  circle?: CircleSnapshot;
  /** Read failures in live mode. Never filled with mock values instead. */
  errors: string[];
};

export type SelfIdentity = {
  registration?: { key: string; agentId: number; verified: boolean };
  paymentPreference?: string;
  ownedAccounts?: { address: string; verified: boolean }[];
};

/** Public JSON of an agent. Live mode never advertises an endpoint that was not read from ENS. */
export const liveAgent = (a: Agent, mode: Snapshot["mode"], self: Snapshot["selfEndpoints"] = {}, identity?: SelfIdentity) => ({
  ...publicAgent(a),
  ...(mode === "live" && a.isSelf && { endpoints: self, ...(identity && { identity }) }),
  source: mode,
});

export const findIn = (agents: Agent[], label: string) => agents.find((a) => a.label === label || a.name === label);

export const shortAddress = (addr: string) => (addr.length > 10 ? `${addr.slice(0, 6)}…${addr.slice(-4)}` : addr);

/** Format 6-decimal token units (MockUSD) into a concise decimal string. */
export const formatUsdUnits = (raw: string | number | bigint, decimals = 6) => {
  const n = Number(raw) / 10 ** decimals;
  return Number.isFinite(n) ? `${+n.toFixed(2)}` : "0";
};

/** Match an EVM circle member address to an ENS/HCS Agent via its Mirror Node Hedera account id. */
export function resolveCircleAgent(address: string, agents: Agent[], members: CircleMember[] = []): Agent | undefined {
  const lower = address.toLowerCase();
  const member = members.find((m) => m.address.toLowerCase() === lower);
  if (!member?.hederaAccount) return undefined;
  return agents.find((a) => a.hederaAccount === member.hederaAccount && !a.isSelf) ?? agents.find((a) => a.hederaAccount === member.hederaAccount);
}

/** True when tx is a real Hedera transaction id (0.0.x@sec.nano) or 32-byte EVM tx hash (0x...). */
export const isOnChainTx = (tx: string) => tx.includes("@") || /^0x[0-9a-fA-F]{64}$/.test(tx);

// STATUS epoch-billing-label: DIPERBAIKI 2026-12-05 | unit LOLOS (engine.test.ts) | E2E BELUM
// Live bills belong to the last closed epoch (dueAt set); epoch.id is the one still open.
export const billedEpoch = ({ epoch, mode }: Pick<Snapshot, "epoch" | "mode">) => (mode === "live" && epoch.dueAt ? epoch.id - 1 : epoch.id);
