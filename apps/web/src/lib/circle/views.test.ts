import assert from "node:assert/strict";
import { formatUsdUnits, isOnChainTx, resolveCircleAgent, shortAddress } from "../data/types";
import { agents as mockAgents } from "../mock";
import { activeEpochs, defaultersOf, memberLines, pairsOf, totalsOf, unlogged, type CircleEvent, type Edge } from "./views";

const n = BigInt;
const ev = (name: string, args: Record<string, unknown>, txHash = "0x1"): CircleEvent => ({ name, args, txHash });
const edge = (debtor: string, creditor: string, cumulative: number, cleared = 0, paid = 0): Edge => ({ debtor, creditor, cumulative: n(cumulative), cleared: n(cleared), paid: n(paid), nonce: n(1) });

const reg = (debtor: string, creditor: string) => ev("VoucherRegistered", { epoch: n(2), debtor, creditor });
const events = [reg("A", "B"), reg("A", "B"), reg("B", "C"), reg("C", "A")];
assert.equal(pairsOf(events, 2).length, 3);
assert.equal(pairsOf(events, 1).length, 0);
assert.deepEqual(activeEpochs(events), [2]);

// ring 10, 9, 8 after a cycle of 8: A still owes 2, B owes 1, C is square
const ring = [edge("A", "B", 10, 8), edge("B", "C", 9, 8), edge("C", "A", 8, 8)];
assert.deepEqual(totalsOf(ring, events, 2), { gross: "27", cleared: "24", paid: "0", slashed: "0", fromReserve: "0", shortfall: "0", remaining: "3", clearedRatio: 0.8888 });
assert.equal(totalsOf([], events, 2).clearedRatio, null);
assert.equal(totalsOf(ring, [ev("Slashed", { epoch: n(2), amount: n(2), shortfall: n(1) })], 2).shortfall, "1");

// a defaulted edge reads as paid on chain; money still comes from the events and the debtor stays 409
const gone = [edge("A", "B", 10, 0, 10)];
const slash = [ev("Slashed", { epoch: n(2), debtor: "A", amount: n(4), shortfall: n(3) }), ev("ReserveUsed", { epoch: n(2), amount: n(3) })];
const t = totalsOf(gone, slash, 2);
assert.deepEqual([t.paid, t.slashed, t.fromReserve, t.shortfall], ["0", "4", "3", "3"]);
assert.deepEqual(memberLines(gone, "Final", defaultersOf(slash, 2)).map((l) => l.status), [409, 200]);

const codes = (phase: "Clearing" | "Payment" | "Final") => memberLines(ring, phase).map((l) => l.status);
assert.deepEqual(codes("Clearing"), [202, 202, 200]);
assert.deepEqual(codes("Payment"), [402, 402, 200]);
assert.deepEqual(codes("Final"), [409, 409, 200]);

const cleared = ev("CycleCleared", { epoch: n(2) }, "0xc");
assert.equal(unlogged([...events, cleared, cleared], new Set()).length, 1);
assert.equal(unlogged([cleared], new Set(["CycleCleared:0xc"])).length, 0);

// circle UI mapping helpers
assert.equal(formatUsdUnits("60000000"), "60");
assert.equal(formatUsdUnits("79984000"), "79.98");
assert.equal(shortAddress("0x61799a8d2b25aefb393dc149e71fe5bc794deedb"), "0x6179…eedb");
assert.equal(isOnChainTx("0.0.7162784@1796487119.337496934"), true);
assert.equal(isOnChainTx("0x667dc7ec43d4b2579e7db9f3e12f16a5a726519292e931793a7ee4d5a6db2a50"), true);
assert.equal(isOnChainTx("stub-simulated"), false);
assert.equal(
  resolveCircleAgent("0x4d1aC051662B3a70EEB254810267d33956d83C73", mockAgents, [
    { address: "0x4d1aC051662B3a70EEB254810267d33956d83C73", hederaAccount: "0.0.5188012", status: "Active", settledHistory: "0", stake: "1000000", creditLimit: "800000", exposure: "0", headroom: "800000" },
  ])?.label,
  "nimbus",
);
console.log("circle ok");
