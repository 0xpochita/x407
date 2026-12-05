// Client-safe types and helpers for the data layer (no server imports here).
import { publicAgent, type Agent, type Decision, type LedgerEntry } from "../mock";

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
  /** Fee quoted for the next loan (F10.1). */
  feeHbar: number;
  avgScoreHistory: number[];
  now: string;
  hcsTopic: string;
  /** Live mode only: raw HCS message per ledger entry id. */
  messages?: Record<string, unknown>;
  erc8004: { registry: string; chain: string; agentId: number | null };
  /** Read failures in live mode. Never filled with mock values instead. */
  errors: string[];
};

/** Public JSON of an agent. Live mode never advertises an endpoint that was not read from ENS. */
export const liveAgent = (a: Agent, mode: Snapshot["mode"], self: Snapshot["selfEndpoints"] = {}) => ({
  ...publicAgent(a),
  ...(mode === "live" && a.isSelf && { endpoints: self }),
  source: mode,
});

export const findIn = (agents: Agent[], label: string) => agents.find((a) => a.label === label || a.name === label);

// STATUS epoch-billing-label: DIPERBAIKI 2026-12-05 | unit LOLOS (engine.test.ts) | E2E BELUM
// Live bills belong to the last closed epoch (dueAt set); epoch.id is the one still open.
export const billedEpoch = ({ epoch, mode }: Pick<Snapshot, "epoch" | "mode">) => (mode === "live" && epoch.dueAt ? epoch.id - 1 : epoch.id);
