// Pure view model of the live circle for the landing page. Everything comes from the snapshot the console already reads
// (on-chain state through the circle contract and the mirror node); nothing here is a fixed number.
import type { Agent } from "../mock";
import { formatUsdUnits, resolveCircleAgent, shortAddress, type CircleEpochReport, type CircleSnapshot } from "../data/types";

export type LandingMember = {
  address: string;
  short: string;
  account?: string;
  label?: string;
  status: string;
  stake: string;
  limit: string;
};

export type LandingEdge = {
  debtor: string;
  debtorShort: string;
  creditor: string;
  creditorShort: string;
  cumulative: string;
  cleared: string;
  cash: string;
  remaining: string;
  cumulativeNum: number;
  clearedNum: number;
  cashNum: number;
  remainingNum: number;
};

export type LandingReport = {
  epoch: number;
  phase: string;
  gross: string;
  cleared: string;
  paid: string;
  slashed: string;
  remaining: string;
  grossNum: number;
  clearedNum: number;
  paidNum: number;
  ratioPct: number | null;
  edges: LandingEdge[];
  cycles: { tx: string; size: number; amount: string; cleared: string; solver: string; members: string[] }[];
};

export type LandingProof = {
  circle: string;
  decimals: number;
  members: { total: number; active: number; suspended: number; rows: LandingMember[]; chips: LandingMember[] };
  now: { epoch: number; phase: string };
  windows: { open: number; clearing: number; payment: number };
  /** Percent of a member's stake that becomes its credit limit, and the growth per unit of cash settled. */
  limitPct: number;
  growthPct: number;
  reserve: string;
  /** Cleared epochs in descending order from the circle summary. */
  clearedEpochs: number[];
  /** Preloaded epoch reports keyed by epoch number. */
  reports: Record<number, LandingReport>;
  /** Default epoch report (207 organic when present, otherwise the most recent cleared or debt-bearing epoch). */
  report: null | LandingReport;
};

const ROWS = 5;
const toNum = (raw: string | number | bigint, decimals: number) => {
  const n = Number(raw) / 10 ** decimals;
  return Number.isFinite(n) ? n : 0;
};

/** Convert a raw CircleEpochReport (from snapshot or /api/circle/epochs/<N>) into the landing view model. */
export function landingReport(r: CircleEpochReport, chips: LandingMember[], decimals = 6): LandingReport {
  const labelOf = new Map<string, string>();
  for (const m of chips) {
    if (m.label) labelOf.set(m.address.toLowerCase(), m.label);
  }
  const shortOf = (addr: string) => labelOf.get(addr.toLowerCase()) ?? shortAddress(addr);

  const edges: LandingEdge[] = r.edges.map((e) => ({
    debtor: e.debtor,
    debtorShort: shortOf(e.debtor),
    creditor: e.creditor,
    creditorShort: shortOf(e.creditor),
    cumulative: formatUsdUnits(e.cumulative, decimals),
    cleared: formatUsdUnits(e.cleared, decimals),
    cash: formatUsdUnits(e.paid, decimals),
    remaining: formatUsdUnits(e.remaining, decimals),
    cumulativeNum: toNum(e.cumulative, decimals),
    clearedNum: toNum(e.cleared, decimals),
    cashNum: toNum(e.paid, decimals),
    remainingNum: toNum(e.remaining, decimals),
  }));

  return {
    epoch: r.epoch,
    phase: r.phase,
    gross: formatUsdUnits(r.totals.gross, decimals),
    cleared: formatUsdUnits(r.totals.cleared, decimals),
    paid: formatUsdUnits(r.totals.paid, decimals),
    slashed: formatUsdUnits(r.totals.slashed, decimals),
    remaining: formatUsdUnits(r.totals.remaining, decimals),
    grossNum: toNum(r.totals.gross, decimals),
    clearedNum: toNum(r.totals.cleared, decimals),
    paidNum: toNum(r.totals.paid, decimals),
    ratioPct: r.totals.clearedRatio === null ? null : Math.round(r.totals.clearedRatio * 1000) / 10,
    edges,
    cycles: r.cycles.map((c) => ({
      tx: c.txHash,
      size: c.members.length,
      amount: formatUsdUnits(c.amount, decimals),
      cleared: formatUsdUnits(BigInt(c.amount) * BigInt(c.members.length), decimals),
      solver: shortAddress(c.solver),
      members: c.members,
    })),
  };
}

/** null when the circle is not read (mock mode, or the read failed): the page then shows its static explanation only. */
export function landingProof(circle?: CircleSnapshot, agents: Agent[] = []): LandingProof | null {
  const o = circle?.overview;
  if (!circle || !o) return null;
  const mem = circle.members;
  const rank = (s: string) => (s === "Active" ? 0 : s === "Suspended" ? 2 : 1);
  const allMembers: LandingMember[] = [...mem]
    .filter((m) => m.status !== "None")
    .sort((a, b) => rank(a.status) - rank(b.status) || Number(BigInt(b.stake) - BigInt(a.stake)))
    .map((m) => {
      const matched = agents.length ? resolveCircleAgent(m.address, agents, mem) : undefined;
      return {
        address: m.address,
        short: shortAddress(m.address),
        account: m.hederaAccount,
        label: matched?.label,
        status: m.status,
        stake: formatUsdUnits(m.stake, o.decimals),
        limit: formatUsdUnits(m.creditLimit, o.decimals),
      };
    });

  const reports: Record<number, LandingReport> = {};
  if (circle.reports) {
    for (const [k, raw] of Object.entries(circle.reports)) {
      if (raw) reports[Number(k)] = landingReport(raw, allMembers, o.decimals);
    }
  }
  if (circle.report && !reports[circle.report.epoch]) {
    reports[circle.report.epoch] = landingReport(circle.report, allMembers, o.decimals);
  }
  const defaultReport = reports[207] ?? (circle.report ? reports[circle.report.epoch] ?? landingReport(circle.report, allMembers, o.decimals) : null);
  const clearedEpochs = circle.epochs.filter((e) => BigInt(e.cleared) > BigInt(0)).map((e) => e.epoch);

  return {
    circle: o.circle,
    decimals: o.decimals,
    members: {
      total: mem.length || o.members,
      active: mem.filter((m) => m.status === "Active").length,
      suspended: mem.filter((m) => m.status === "Suspended").length,
      rows: allMembers.slice(0, ROWS),
      chips: allMembers,
    },
    now: { epoch: o.currentEpoch, phase: o.phase },
    windows: o.windows,
    limitPct: o.params.limitBps / 100,
    growthPct: o.params.growthBps / 100,
    reserve: formatUsdUnits(o.reserveFund, o.decimals),
    clearedEpochs,
    reports,
    report: defaultReport,
  };
}
