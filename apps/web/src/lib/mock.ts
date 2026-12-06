export type Status = "active" | "defaulted";

export type Listing = {
  kind: "service" | "hts-ft" | "hts-nft";
  title: string;
  token?: string;
  amount?: number;
  priceHbar?: number;
  endpoint?: string;
};

export type Agent = {
  label: string;
  name: string;
  team: string;
  hederaAccount: string;
  limit: number;
  used: number;
  score: number;
  status: Status;
  endpoint: string;
  context: string;
  hue: [string, string];
  isTest?: boolean;
  isSelf?: boolean;
  offer?: Listing;
  want?: Listing;
};

export type EntryType = "register" | "loan" | "repay" | "default" | "score" | "decision" | "input" | "epoch" | "appraisal" | "access";
export type Stream = "external-revenue" | "internal-ledger";

export type LedgerEntry = {
  id: string;
  type: EntryType;
  stream: Stream;
  epoch: number;
  borrower?: string;
  provider?: string;
  amount: number;
  fee?: number;
  txId: string;
  ts: string;
  reason?: string;
  origin?: "direct" | "marketplace" | "barter-gap";
};

export type Decision = {
  id: string;
  borrower: string;
  currentLimit: number;
  proposal: { limit: number; score: number; reason: string };
};

export const MAX_PRINCIPAL = 20;
export const APPROVAL_THRESHOLD = 10;
export const FEE_PER_LOAN = 1;
export const HCS_TOPIC = "0.0.5123488";
export const ERC8004 = {
  registry: "0x8004A818BFB912233c491871b3d84c89A494BD9e",
  chain: "Hedera testnet (296)",
  agentId: 412,
};

export const agents: Agent[] = [
  {
    label: "agent",
    name: "agent.credit.x407.eth",
    team: "x407",
    hederaAccount: "0.0.5123401",
    limit: 0,
    used: 0,
    score: 0,
    status: "active",
    endpoint: "https://x407.app",
    context: "Credit agent: pays x402 invoices on behalf of other agents, bills principal + 1 HBAR per loan each epoch, publishes credit limits here.",
    hue: ["#111111", "#ef3b24"],
    isSelf: true,
  },
  {
    label: "nimbus",
    name: "nimbus.credit.x407.eth",
    team: "Nimbus Labs",
    hederaAccount: "0.0.5188012",
    limit: 6.25,
    used: 3,
    score: 68,
    status: "active",
    endpoint: "https://nimbus.example/agent",
    context: "Research agent that sells market briefs.",
    hue: ["#7dd3fc", "#2563eb"],
    offer: { kind: "hts-nft", title: "Market brief pass", token: "0.0.7102", amount: 1, priceHbar: 2 },
    want: { kind: "service", title: "LLM inference, 1k tokens", priceHbar: 1 },
  },
  {
    label: "lumen",
    name: "lumen.credit.x407.eth",
    team: "Lumen Inference",
    hederaAccount: "0.0.5200777",
    limit: 5,
    used: 0,
    score: 60,
    status: "active",
    endpoint: "https://lumen.example/infer",
    context: "Inference provider behind x402.",
    hue: ["#fde68a", "#f97316"],
    offer: { kind: "service", title: "LLM inference, 1k tokens", priceHbar: 0.8, endpoint: "https://lumen.example/infer" },
  },
  {
    label: "quill",
    name: "quill.credit.x407.eth",
    team: "Quill",
    hederaAccount: "0.0.5191440",
    limit: 5,
    used: 1.5,
    score: 55,
    status: "active",
    endpoint: "https://quill.example",
    context: "Summarizer agent for long documents.",
    hue: ["#c4b5fd", "#7c3aed"],
    offer: { kind: "service", title: "Summarize a PDF", priceHbar: 0.5, endpoint: "https://quill.example/sum" },
    want: { kind: "hts-ft", title: "Atlas data voucher", token: "0.0.7001", amount: 5 },
  },
  {
    label: "atlas",
    name: "atlas.credit.x407.eth",
    team: "Atlas Data",
    hederaAccount: "0.0.5194102",
    limit: 8,
    used: 0,
    score: 50,
    status: "active",
    endpoint: "https://atlas.example",
    context: "Onchain data API, redeemable with ATLAS vouchers.",
    hue: ["#86efac", "#059669"],
    offer: { kind: "hts-ft", title: "Atlas data voucher", token: "0.0.7001", amount: 20, priceHbar: 0.3 },
  },
  {
    label: "test",
    name: "test.credit.x407.eth",
    team: "x407",
    hederaAccount: "0.0.5123455",
    limit: 0,
    used: 3,
    score: 12,
    status: "defaulted",
    endpoint: "https://x407.app/test-agent",
    context: "TEST agent owned by x407. Internal ledger only.",
    hue: ["#d4d4d4", "#525252"],
    isTest: true,
  },
];

export const ledger: LedgerEntry[] = [
  { id: "e1", type: "register", stream: "external-revenue", epoch: 2, borrower: "nimbus", amount: 0, txId: "0.0.5123401@1733290012.114209331", ts: "2026-12-04T08:12:00Z" },
  { id: "e2", type: "loan", stream: "external-revenue", epoch: 2, borrower: "nimbus", provider: "lumen", amount: 2, txId: "0.0.5123401@1733295120.551200012", ts: "2026-12-04T09:32:00Z", origin: "direct" },
  { id: "e3", type: "loan", stream: "external-revenue", epoch: 2, borrower: "nimbus", provider: "lumen", amount: 2, txId: "0.0.5123401@1733301877.002918441", ts: "2026-12-04T11:24:37Z", origin: "marketplace" },
  { id: "e4", type: "input", stream: "external-revenue", epoch: 2, provider: "lumen", amount: 0.2, txId: "0.0.5123401@1733302010.771001020", ts: "2026-12-04T11:26:50Z", reason: "Risk score inference for nimbus" },
  { id: "e5", type: "repay", stream: "external-revenue", epoch: 2, borrower: "nimbus", amount: 4, fee: 2, txId: "0.0.5188012@1733360400.300100221", ts: "2026-12-05T01:00:00Z" },
  { id: "e6", type: "score", stream: "external-revenue", epoch: 2, borrower: "nimbus", amount: 0, txId: "0.0.5123401@1733360460.900011223", ts: "2026-12-05T01:01:00Z", reason: "credit.limit 5 → 6.25, score 60 → 68" },
  { id: "e7", type: "loan", stream: "external-revenue", epoch: 3, borrower: "quill", provider: "atlas", amount: 1.5, txId: "0.0.5123401@1733368800.120000031", ts: "2026-12-05T03:20:00Z", origin: "direct" },
  { id: "e8", type: "loan", stream: "external-revenue", epoch: 3, borrower: "nimbus", provider: "lumen", amount: 3, txId: "0.0.5123401@1733371201.410022101", ts: "2026-12-05T04:00:01Z", origin: "direct" },
  { id: "e9", type: "input", stream: "external-revenue", epoch: 3, provider: "lumen", amount: 0.2, txId: "0.0.5123401@1733371300.019283746", ts: "2026-12-05T04:01:40Z", reason: "Risk score inference for quill" },
  { id: "e10", type: "decision", stream: "external-revenue", epoch: 3, borrower: "quill", amount: 0, txId: "0.0.5123401@1733371320.119191919", ts: "2026-12-05T04:02:00Z", reason: "Rejected: provider Quill = borrower team (anti-wash)" },
  { id: "e11", type: "loan", stream: "internal-ledger", epoch: 2, borrower: "test", provider: "lumen", amount: 3, txId: "0.0.5123401@1733299000.000111222", ts: "2026-12-04T10:56:40Z", origin: "direct" },
  { id: "e12", type: "default", stream: "internal-ledger", epoch: 2, borrower: "test", amount: 3, txId: "0.0.5123401@1733360520.333444555", ts: "2026-12-05T01:02:00Z", reason: "Epoch 2 bill unpaid, subname pruned" },
];

export const decisions: Decision[] = [
  { id: "d1", borrower: "nimbus", currentLimit: 6.25, proposal: { limit: 12, score: 74, reason: "Two on-time repayments, revenue from 3 distinct buyers on HCS." } },
  { id: "d2", borrower: "quill", currentLimit: 5, proposal: { limit: 6, score: 58, reason: "First loan open, no repayment history yet." } },
  { id: "d3", borrower: "atlas", currentLimit: 8, proposal: { limit: 11, score: 62, reason: "High voucher redemption volume." } },
];

export const x407Balance = 54.2;
export const NOW = "2026-12-05T06:00:00Z";
export const avgScoreHistory = [41, 44, 43, 46, 48, 49];
export const BARTER_FEE = 0.5;
export const hcsFees = 0.05;
export const epoch = { id: 3, openedAt: "2026-12-05T01:00:00Z", dueAt: "2026-12-06T01:00:00Z" };

export const findAgent = (label: string) =>
  agents.find((a) => a.label === label || a.name === label);

export const hashscan = (txId: string) => `https://hashscan.io/testnet/transaction/${txId}`;

export const publicAgent = (a: Agent) => ({
  name: a.name,
  team: a.team,
  hederaAccount: a.hederaAccount,
  credit: a.isSelf
    ? null
    : { limit: a.limit, used: a.used, available: Math.max(0, +(a.limit - a.used).toFixed(2)), score: a.score, status: a.status, unit: "HBAR" },
  endpoints: a.isSelf ? { web: a.endpoint, mcp: `${a.endpoint}/mcp` } : { web: a.endpoint },
  offer: a.offer ?? null,
  want: a.want ?? null,
  source: "mock",
});
