// Pure view model of the live circle for the landing page. Everything comes from the snapshot the console already reads
// (on-chain state through the circle contract and the mirror node); nothing here is a fixed number.
import { formatUsdUnits, shortAddress, type CircleSnapshot } from "../data/types";

export type LandingMember = { address: string; short: string; account?: string; status: string; stake: string; limit: string };

export type LandingProof = {
  circle: string;
  members: { total: number; active: number; suspended: number; rows: LandingMember[] };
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
    ratioPct: number | null;
    cycles: { tx: string; size: number; amount: string; solver: string }[];
  };
};

const ROWS = 5;

/** null when the circle is not read (mock mode, or the read failed): the page then shows its static explanation only. */
export function landingProof(circle?: CircleSnapshot): LandingProof | null {
  const o = circle?.overview;
  if (!circle || !o) return null;
  const mem = circle.members;
  const r = circle.report;
  const rank = (s: string) => (s === "Active" ? 0 : s === "Suspended" ? 2 : 1);
  const rows = [...mem]
    .filter((m) => m.status !== "None")
    .sort((a, b) => rank(a.status) - rank(b.status) || Number(BigInt(b.stake) - BigInt(a.stake)))
    .slice(0, ROWS)
    .map((m) => ({ address: m.address, short: shortAddress(m.address), account: m.hederaAccount, status: m.status, stake: formatUsdUnits(m.stake, o.decimals), limit: formatUsdUnits(m.creditLimit, o.decimals) }));
  return {
    circle: o.circle,
    members: { total: mem.length || o.members, active: mem.filter((m) => m.status === "Active").length, suspended: mem.filter((m) => m.status === "Suspended").length, rows },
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
      ratioPct: r.totals.clearedRatio === null ? null : Math.round(r.totals.clearedRatio * 1000) / 10,
      cycles: r.cycles.map((c) => ({ tx: c.txHash, size: c.members.length, amount: formatUsdUnits(c.amount, o.decimals), solver: shortAddress(c.solver) })),
    },
  };
}
