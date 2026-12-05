// F9.4 ledger export: HCS records -> flat rows (JSON/CSV) with HashScan links, plus a margin summary. Pure functions.
import type { HcsRecord } from "./contracts";
import { TINYBAR_PER_HBAR } from "./contracts";

const hbar = (t?: number) => (t === undefined ? null : t / TINYBAR_PER_HBAR);
const HS = "https://hashscan.io/testnet";

export type LedgerRow = {
  seq: number;
  consensusTimestamp: string;
  type: string;
  stream: string;
  epoch: number;
  borrower: string | null;
  borrowerAccount: string | null;
  provider: string | null;
  amountHbar: number | null;
  feeHbar: number | null;
  invoiceId: string | null;
  txId: string | null;
  reason: string | null;
  txUrl: string | null;
  messageUrl: string;
};

export const toRows = (records: HcsRecord[], topicId: string): LedgerRow[] =>
  records.map((r) => ({
    seq: r.sequenceNumber,
    consensusTimestamp: r.consensusTimestamp,
    type: r.type,
    stream: r.stream,
    epoch: r.epoch,
    borrower: r.borrower?.label ?? null,
    borrowerAccount: r.borrower?.account ?? null,
    provider: r.provider?.account ?? null,
    amountHbar: hbar(r.amountTinybar),
    feeHbar: hbar(r.feeTinybar),
    invoiceId: r.invoiceId ?? null,
    txId: r.txId ?? null,
    reason: r.reason ?? null,
    txUrl: r.txId ? `${HS}/transaction/${r.txId}` : null,
    messageUrl: `${HS}/topic/${topicId}?s=${encodeURIComponent(r.consensusTimestamp)}`,
  }));

export type MarginSummary = {
  externalFeesHbar: number;
  inputsHbar: number;
  networkFeesHbar: number;
  lossesHbar: number;
  netHbar: number;
  internal: { feesHbar: number; inputsHbar: number; lossesHbar: number };
  note: string;
};

const sum = (rs: HcsRecord[], pick: (r: HcsRecord) => number | undefined) => rs.reduce((s, r) => s + (pick(r) ?? 0), 0) / TINYBAR_PER_HBAR;
const round = (n: number) => Math.round(n * 1e8) / 1e8;

/** Same rule as credit.ts margin(): only the external-revenue stream counts as revenue; internal-ledger is reported apart. */
export function marginSummary(records: HcsRecord[], networkFeesHbar: number): MarginSummary {
  const by = (stream: string, type: string) => records.filter((r) => r.stream === stream && r.type === type);
  const ext = { fees: sum(by("external-revenue", "repay"), (r) => r.feeTinybar), inputs: sum(by("external-revenue", "input"), (r) => r.amountTinybar), losses: sum(by("external-revenue", "default"), (r) => r.amountTinybar) };
  return {
    externalFeesHbar: round(ext.fees),
    inputsHbar: round(ext.inputs),
    networkFeesHbar: round(networkFeesHbar),
    lossesHbar: round(ext.losses),
    netHbar: round(ext.fees - ext.inputs - networkFeesHbar - ext.losses),
    internal: {
      feesHbar: round(sum(by("internal-ledger", "repay"), (r) => r.feeTinybar)),
      inputsHbar: round(sum(by("internal-ledger", "input"), (r) => r.amountTinybar)),
      lossesHbar: round(sum(by("internal-ledger", "default"), (r) => r.amountTinybar)),
    },
    note: "Net counts only the external-revenue stream. Internal-ledger rows (team accounts) are shown apart and are not revenue.",
  };
}

const COLS: (keyof LedgerRow)[] = ["seq", "consensusTimestamp", "type", "stream", "epoch", "borrower", "borrowerAccount", "provider", "amountHbar", "feeHbar", "invoiceId", "txId", "reason", "txUrl", "messageUrl"];

/** CSV cell: quote when needed; neutralise spreadsheet formulas (=,+,-,@) in text fields. */
export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  let s = String(v);
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: LedgerRow[]): string {
  return [COLS.join(","), ...rows.map((r) => COLS.map((c) => csvCell(r[c])).join(","))].join("\n") + "\n";
}
