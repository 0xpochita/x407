// bun src/scale-plan.test.ts: verify graph invariants, solver clearing, and HBAR budget caps without network access.
import assert from "node:assert/strict";
import { buildScalePlan, maxVouchersForBudget } from "./scale-plan.js";

const p26 = buildScalePlan(26, BigInt(1790e9));
assert.equal(p26.edges.length, 26);
assert.equal(new Set(p26.edges.map((e) => `${e.from}>${e.to}`)).size, 26);
assert.equal(p26.edges.some((e) => e.from === e.to), false);
assert.equal(p26.cycles.length, 2);
assert.deepEqual(p26.cycles.map((c) => c.members.length), [8, 8]);
assert.equal(p26.cleared, 88);
assert.equal(p26.cashEdges, 10);
assert.ok(p26.estimate.memberHbar < 8, `expected < 8 HBAR, got ${p26.estimate.memberHbar}`);
assert.ok(p26.estimate.keeperHbar < 1.5, `expected keeper < 1.5 HBAR, got ${p26.estimate.keeperHbar}`);

// T and B sit at the DAG sink with 0 cash edges to settle (so TEST sends zero txs in run/pay), and no member has >2 settles.
assert.equal(p26.edges.filter((e) => e.role === "cash" && (e.from === "B" || e.from === "T")).length, 0);
for (const m of p26.order) {
  assert.ok(p26.edges.filter((e) => e.role === "cash" && e.from === m).length <= 2, `${m} has too many cash settles`);
}

// Budget selector picks 26 for an 8 HBAR cap (with 0.10 HBAR safety) at 1790 gwei and never exceeds the cap.
const chosen = maxVouchersForBudget(8, BigInt(1790e9), 0.1, 60);
assert.equal(chosen.vouchers, 26);
assert.ok(chosen.estimate.memberHbar + 0.1 <= 8);

console.log("scale-plan ok");
