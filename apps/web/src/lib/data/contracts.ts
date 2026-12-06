// Shared contract between the data adapters (ENS, Hedera, HCS, x402, LLM) and the app.
// Each adapter lives in its own file under lib/data/ and implements one interface below.
// Keep this file stable: change it only in a dedicated PR and tell every workstream owner.

import type { Listing, Status } from "../mock";

export const TINYBAR_PER_HBAR = 100_000_000;
export const hbarToTinybar = (hbar: number) => Math.round(hbar * TINYBAR_PER_HBAR);
export const tinybarToHbar = (tinybar: number) => tinybar / TINYBAR_PER_HBAR;

// ---- HCS message (PRD 8.2) -------------------------------------------------

export type HcsType =
  | "register"
  | "loan"
  | "repay"
  | "default"
  | "score"
  | "decision"
  | "input"
  | "offer"
  | "barter-propose"
  | "barter-executed"
  | "barter-expired"
  | "appraisal"
  | "appraisal-proof"
  | "access" // class C broker call
  | "epoch"; // circle audit entry: reason = contract event name, txId = EVM tx hash

export type HcsStream = "external-revenue" | "internal-ledger";

export type HcsParty = { label?: string; account: string; team?: string };

export type HcsLeg = {
  from: string;
  to: string;
  kind: "hbar" | "hts-ft" | "hts-nft";
  token?: string;
  amount: number;
  revenue: boolean;
};

export type HcsMessage = {
  v: 1;
  type: HcsType;
  stream: HcsStream;
  epoch: number;
  borrower?: HcsParty;
  provider?: HcsParty; // only on "loan"
  amountTinybar?: number;
  feeTinybar?: number; // "repay" and "barter-executed"
  invoiceId?: string;
  txId?: string;
  reason?: string; // "decision" and rejections
  origin?: "direct" | "marketplace" | "barter-gap"; // "loan"
  legs?: HcsLeg[]; // "barter-*"
  scheduleId?: string; // "barter-*"
  proposal?: { limit: number; score: number; reason: string }; // "decision"
  appraisal?: {
    price: number;
    low: number;
    high: number;
    confidence: number;
    verdict: string;
    assetClass: string;
    mode?: "rule" | "llm";
    model?: string;
    clamped?: boolean;
    isolation?: "sandscale" | "not isolated";
  }; // "appraisal" (mUSD)
  access?: { grantId: number; class: "C"; path: string; upstreamStatus: number; amount: string; settleTx?: string; secretSource: "vault" | "server-env" }; // "access" (class C broker call)
  sandbox?: {
    inputHash: string;
    outputHash: string;
    sandboxId: string;
    runId: string;
    rubricHash?: string;
    llmRequestHash?: string;
    llmResponseHash?: string;
  }; // isolated run, hashed I/O
  proof?: { appraisalSeq: number; part: number; total: number; data: string }; // chunked gzipped base64 proofData for durable verification
  ts: string; // ISO 8601
};

export type HcsRecord = HcsMessage & { sequenceNumber: number; consensusTimestamp: string };

// ---- Hedera (workstream B, lib/data/hedera.ts + hcs.ts + x402.ts) ----------

export type PaymentRequirements = {
  scheme: string; // "exact"
  network: string; // "hedera-testnet"
  maxAmountRequired: string; // tinybar as string
  payTo: string; // provider account 0.0.x
  asset?: string;
  resource?: string;
  description?: string;
  extra?: Record<string, unknown>;
};

export interface HederaAdapter {
  /** x407 operator account id (0.0.x). */
  accountId(): string;
  /** Balance in HBAR, read from the mirror node. */
  balanceHbar(accountId?: string): Promise<number>;
  /** Sum of network fees paid by the x407 account since `sinceIso`, in HBAR (mirror node). */
  feesPaidHbar(sinceIso?: string): Promise<number>;
  /** Plain HBAR transfer from the x407 account. Returns the transaction id. */
  transferHbar(to: string, tinybar: number, memo?: string): Promise<{ txId: string }>;
  /** Mirror-node check that `from` paid `to` at least `tinybar` after `sinceIso`. */
  findPayment(q: { from: string; to: string; tinybar: number; sinceIso: string }): Promise<{ txId: string } | null>;
}

export interface HcsAdapter {
  topicId(): string;
  publish(msg: HcsMessage): Promise<{ sequenceNumber: number; txId: string }>;
  /** All messages on the topic (mirror node), oldest first. */
  read(sinceSequence?: number): Promise<HcsRecord[]>;
}

export interface X402Adapter {
  /**
   * Pay a provider's 402 on a borrower's behalf (F2.5) or, in reseller mode (F2.6),
   * call the resource and return its body. Each invoiceId is paid once (N3).
   */
  pay(req: PaymentRequirements, invoiceId: string): Promise<{ txId: string; paymentHeader?: string }>;
}

// ---- ENS (workstream A, lib/data/ens.ts) -----------------------------------

export type CreditRecord = {
  name: string; // <label>.credit.x407.eth
  limit: number; // HBAR
  score: number; // 0..100
  status: Status;
  hederaAccount: string;
  endpoint?: string; // agent-endpoint[web]
  context?: string; // agent-context
  offer?: Listing; // x407.offer
  want?: Listing; // x407.want
};

export interface EnsAdapter {
  /** Read at request time, never cached at build time (N5). Null when the name does not resolve. */
  getCredit(name: string): Promise<CreditRecord | null>;
  /** Create <label>.credit.x407.eth with initial records (F1.2, F1.3). Returns tx hashes. */
  createSubname(label: string, init: Omit<CreditRecord, "name">): Promise<{ txHashes: string[] }>;
  /** Write credit.limit / credit.score / credit.status (F3.5, F4.1). */
  setCredit(label: string, patch: Partial<Pick<CreditRecord, "limit" | "score" | "status">>): Promise<{ txHash: string }>;
  /** Write x407.offer / x407.want on the borrower's behalf (F12.1). */
  setListing(label: string, patch: { offer?: Listing | null; want?: Listing | null }): Promise<{ txHash: string }>;
  /** Unregister a defaulted borrower (F4.2). */
  prune(label: string): Promise<{ txHash: string }>;
}

// ---- LLM credit officer (workstream D, lib/data/llm.ts) ----------------------

export interface LlmAdapter {
  proposeLimit(input: { label: string; currentLimit: number; history: HcsRecord[] }): Promise<{
    limit: number;
    score: number;
    reason: string;
  }>;
}
