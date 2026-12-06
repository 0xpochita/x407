// Pure view model of the live circle for the landing page. Everything comes from the snapshot the console already reads
// (on-chain state through the circle contract and the mirror node); nothing here is a fixed number.
import type { Agent } from "../mock";
import { formatUsdUnits, resolveCircleAgent, shortAddress, type CircleSnapshot } from "../data/types";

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

export type LandingProof = {
  circle: string;
  members: { total: number; active: number; suspended: number; rows: LandingMember[]; chips: LandingMember[] };
  now: { epoch: number; phase: string };
  windows: { open: number; clearing: number; payment: number };
  /** Percent of a member's stake that becomes its credit limit, and the growth per unit of cash settled. */
  limitPct: number;
  growthPct: number;
  reserve: string;
  /** The most recent epoch whose cycles were cleared (or, failing that, that carries debt). null while the circle has no signed debt. */
  report: null | {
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
};

const ROWS = 5;
const toNum = (raw: string | number | bigint, decimals: number) => {
  const n = Number(raw) / 10 ** decimals;
  return Number.isFinite(n) ? n : 0;
};

/** null when the circle is not read (mock mode, or the read failed): the page then shows its static explanation only. */
export function landingProof(circle?: CircleSnapshot, agents: Agent[] = []): LandingProof | null {
  const o = circle?.overview;
  if (!circle || !o) return null;
  const mem = circle.members;
  const r = circle.report;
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

  const labelOf = new Map<string, string>();
  for (const m of allMembers) {
    if (m.label) labelOf.set(m.address.toLowerCase(), m.label);
  }
  const shortOf = (addr: string) => labelOf.get(addr.toLowerCase()) ?? shortAddress(addr);

  const rawEdges = r?.edges ?? [];
  const edges: LandingEdge[] = rawEdges.map((e) => {
    const cumNum = toNum(e.cumulative, o.decimals);
    const clrNum = toNum(e.cleared, o.decimals);
    const cashNum = toNum(e.paid, o.decimals);
    const remNum = toNum(e.remaining, o.decimals);
    return {
      debtor: e.debtor,
      debtorShort: shortOf(e.debtor),
      creditor: e.creditor,
      creditorShort: shortOf(e.creditor),
      cumulative: formatUsdUnits(e.cumulative, o.decimals),
      cleared: formatUsdUnits(e.cleared, o.decimals),
      cash: formatUsdUnits(e.paid, o.decimals),
      remaining: formatUsdUnits(e.remaining, o.decimals),
      cumulativeNum: cumNum,
      clearedNum: clrNum,
      cashNum,
      remainingNum: remNum,
    };
  });

  return {
    circle: o.circle,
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
    report: r && {
      epoch: r.epoch,
      phase: r.phase,
      gross: formatUsdUnits(r.totals.gross, o.decimals),
      cleared: formatUsdUnits(r.totals.cleared, o.decimals),
      paid: formatUsdUnits(r.totals.paid, o.decimals),
      slashed: formatUsdUnits(r.totals.slashed, o.decimals),
      remaining: formatUsdUnits(r.totals.remaining, o.decimals),
      grossNum: toNum(r.totals.gross, o.decimals),
      clearedNum: toNum(r.totals.cleared, o.decimals),
      paidNum: toNum(r.totals.paid, o.decimals),
      ratioPct: r.totals.clearedRatio === null ? null : Math.round(r.totals.clearedRatio * 1000) / 10,
      edges,
      cycles: r.cycles.map((c) => ({
        tx: c.txHash,
        size: c.members.length,
        amount: formatUsdUnits(c.amount, o.decimals),
        cleared: formatUsdUnits(BigInt(c.amount) * BigInt(c.members.length), o.decimals),
        solver: shortAddress(c.solver),
        members: c.members,
      })),
    },
  };
}
