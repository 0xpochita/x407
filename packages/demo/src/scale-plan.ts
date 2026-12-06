// Parameterized N-obligation graph and HBAR budget estimator across the 8 active testnet members.
import { applyCycle, bestCycle, type Debt } from "@x407/solver/cycles";

export type ScaleEdge = { from: string; to: string; amount: number; role: "cycle1" | "cycle2" | "cash" };
export type ScalePlan = {
  vouchers: number;
  order: readonly string[];
  edges: ScaleEdge[];
  cycles: { members: string[]; amount: number }[];
  gross: number;
  cleared: number;
  cash: number;
  cashEdges: number;
  clearedRatio: number;
  estimate: {
    gasPriceGwei: number;
    registerGas: number;
    settleGas: number;
    clearGasLimit: number;
    memberHbar: number;
    keeperHbar: number;
  };
};

// Ordered so TEST ("T", index 6) and low-HBAR 0x3521 ("B", index 7) sit at the DAG sink with 0 cash settles.
export const SCALE_ORDER = ["C", "G", "H", "F", "D", "E", "T", "B"] as const;

const U = 1_000_000;
const m = (x: number) => BigInt(Math.round(x * U));

// DAG pairs (i < j) disjoint from step +1 (cycle1) and step +3 (cycle2), ordered round-robin across debtors so settles spread evenly.
function dagCashPairs(order: readonly string[]): { from: string; to: string; amount: number }[] {
  const byDebtor: { from: string; to: string; amount: number }[][] = [];
  const baseAmounts = [1.5, 1.2, 1.1, 1.0, 1.0, 1.0];
  for (let i = 0; i < order.length; i++) {
    const row: { from: string; to: string; amount: number }[] = [];
    for (let j = i + 1; j < order.length; j++) {
      const diff = j - i;
      if (diff === 1 || diff === 3) continue; // already used by Cycle 1 (+1) or Cycle 2 (+3)
      row.push({ from: order[i]!, to: order[j]!, amount: baseAmounts[i] ?? 0.9 });
    }
    if (row.length) byDebtor.push(row);
  }
  const out: { from: string; to: string; amount: number }[] = [];
  for (let col = 0; ; col++) {
    let added = false;
    for (const row of byDebtor) {
      if (col < row.length) {
        out.push(row[col]!);
        added = true;
      }
    }
    if (!added) break;
  }
  return out;
}

/** Build a deterministic `vouchers`-edge plan (16..32 edges) with two 8-member cycles + DAG cash edges. */
export function buildScalePlan(vouchers: number, gasPriceWei = BigInt(1790e9)): ScalePlan {
  if (!Number.isInteger(vouchers) || vouchers < 16 || vouchers > 32) {
    throw new Error(`scale voucher count must be an integer between 16 and 32 (got ${vouchers})`);
  }
  const order = SCALE_ORDER;
  const edges: ScaleEdge[] = [];
  for (let i = 0; i < 8; i++) edges.push({ from: order[i]!, to: order[(i + 1) % 8]!, amount: 6.0, role: "cycle1" });
  for (let i = 0; i < 8; i++) edges.push({ from: order[i]!, to: order[(i + 3) % 8]!, amount: 5.0, role: "cycle2" });
  const extra = dagCashPairs(order).slice(0, vouchers - 16);
  for (const e of extra) edges.push({ ...e, role: "cash" });

  // Simulate with the real @x407/solver bestCycle so we verify exact cycle decomposition.
  let debts: Debt[] = edges.map((e) => ({ from: e.from, to: e.to, amount: m(e.amount) }));
  const cycles: { members: string[]; amount: number }[] = [];
  for (let c = bestCycle(debts); c; c = bestCycle(debts)) {
    cycles.push({ members: c.members, amount: Number(c.amount) / U });
    debts = applyCycle(debts, c.members, c.amount);
  }
  const gross = Math.round(edges.reduce((s, e) => s + e.amount, 0) * 100) / 100;
  const cleared = Math.round(cycles.reduce((s, c) => s + c.amount * c.members.length, 0) * 100) / 100;
  const cash = Math.round((gross - cleared) * 100) / 100;

  // Gas estimates calibrated from epoch 207 on Hedera testnet + load.ts 8-node clearCycle measurements:
  // registerVoucher: ~115,500 per edge + ~273,600 cold _exposure/_net across 8 members; settle: ~97,000 per residual edge; 6 top-up transfers: 126,000.
  const registerGas = vouchers * 115_500 + 273_600;
  const settleGas = debts.length * 97_000;
  const topupGas = 6 * 21_000;
  const clearGasLimit = cycles.length * 365_000;
  const gasPrice = Number(gasPriceWei) / 1e18;
  return {
    vouchers,
    order,
    edges,
    cycles,
    gross,
    cleared,
    cash,
    cashEdges: debts.length,
    clearedRatio: Number((cleared / gross).toFixed(4)),
    estimate: {
      gasPriceGwei: Math.round(Number(gasPriceWei) / 1e9),
      registerGas,
      settleGas,
      clearGasLimit,
      memberHbar: Number(((registerGas + settleGas + topupGas) * gasPrice).toFixed(4)),
      keeperHbar: Number((clearGasLimit * gasPrice).toFixed(4)),
    },
  };
}

/** Largest voucher count in [16..maxVouchers] whose estimated member+TEST HBAR fits inside `budgetHbar` (with reserve). */
export function maxVouchersForBudget(budgetHbar: number, gasPriceWei = BigInt(1790e9), safetyHbar = 0.25, maxVouchers = 60): ScalePlan {
  const cap = Math.min(32, maxVouchers);
  for (let v = cap; v >= 16; v--) {
    const p = buildScalePlan(v, gasPriceWei);
    if (p.estimate.memberHbar + safetyHbar <= budgetHbar) return p;
  }
  return buildScalePlan(16, gasPriceWei);
}
