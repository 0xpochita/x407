import assert from "node:assert/strict";
import { applyCycle, bestCycle, type Debt } from "./cycles.js";
import { runOnce, type Circle, type Pair, type Phase } from "./run.js";

const d = (from: string, to: string, amount: number): Debt => ({ from, to, amount: BigInt(amount) });

assert.equal(bestCycle([d("A", "B", 5), d("B", "C", 5)]), null);
assert.equal(bestCycle([d("A", "A", 5)]), null);
assert.deepEqual(bestCycle([d("A", "B", 5), d("B", "A", 3)]), { members: ["A", "B"], amount: BigInt(3) });

// the cycle that removes the most debt wins: the ring of three (8 x 3) over the pair (10 x 2)
const graph = [d("A", "B", 10), d("B", "C", 9), d("C", "A", 8), d("B", "A", 10)];
assert.deepEqual(bestCycle([...graph.slice(0, 3), d("B", "A", 4)]), { members: ["A", "B", "C"], amount: BigInt(8) });
assert.deepEqual(applyCycle(graph.slice(0, 3), ["A", "B", "C"], BigInt(8)), [d("A", "B", 2), d("B", "C", 1)]);

// length limit of the contract: 8 is found, 9 is not
const ring = (n: number) => Array.from({ length: n }, (_, i) => d(`m${i}`, `m${(i + 1) % n}`, 1));
assert.equal(bestCycle(ring(8))!.members.length, 8);
assert.equal(bestCycle(ring(9)), null);

// one pass against an in-memory circle
function fake(phase: Phase, debts: Debt[]) {
  const left = new Map(debts.map((x) => [`${x.from}|${x.to}`, x.amount]));
  const pairs: Pair[] = debts.map((x) => ({ epoch: 1, debtor: x.from, creditor: x.to }));
  const circle: Circle = {
    pairs: async () => [...pairs, ...pairs],
    phaseOf: async () => phase,
    remaining: async (p) => left.get(`${p.debtor}|${p.creditor}`)!,
    clearCycle: async (_epoch, members) => {
      const keys = members.map((m, i) => `${m}|${members[(i + 1) % members.length]}`);
      const min = keys.map((k) => left.get(k)!).reduce((a, b) => (a < b ? a : b));
      assert.ok(min > BigInt(0));
      for (const k of keys) left.set(k, left.get(k)! - min);
      return "0xclear";
    },
    settleFromStake: async (p) => {
      left.set(`${p.debtor}|${p.creditor}`, BigInt(0));
      return "0xslash";
    },
  };
  return { circle, left };
}

const clearing = fake("Clearing", graph);
const done = await runOnce(clearing.circle);
assert.ok(done.length > 0 && done.every((a) => a.kind === "clear"));
assert.equal(bestCycle([...clearing.left].map(([k, amount]) => ({ from: k.split("|")[0]!, to: k.split("|")[1]!, amount }))), null);
// idempotent: a second pass after clearing returns [] and performs no transactions
assert.deepEqual(await runOnce(clearing.circle), []);

// an epoch older than minEpoch is left alone (the pairs of the fake circle are in epoch 1)
assert.deepEqual(await runOnce(fake("Clearing", graph).circle, { minEpoch: 2 }), []);
for (const phase of ["Open", "Payment"] as const) assert.deepEqual(await runOnce(fake(phase, graph).circle), []);

const final = fake("Final", [d("A", "B", 2), d("B", "C", 0)]);
assert.deepEqual((await runOnce(final.circle)).map((a) => a.kind), ["slash"]);
// idempotent: a second pass after slashing returns [] and does not double-slash
assert.deepEqual(await runOnce(final.circle), []);

// concurrent keepers racing on the same shared state cannot double-clear or double-slash
const raceState = new Map<string, bigint>([["A|B", BigInt(4)], ["B|A", BigInt(4)]]);
const raceCircle = (phase: Phase): Circle => ({
  pairs: async () => [{ epoch: 1, debtor: "A", creditor: "B" }, { epoch: 1, debtor: "B", creditor: "A" }],
  phaseOf: async () => phase,
  remaining: async (p) => raceState.get(`${p.debtor}|${p.creditor}`)!,
  clearCycle: async (_epoch, members) => {
    const keys = members.map((m, i) => `${m}|${members[(i + 1) % members.length]}`);
    const min = keys.map((k) => raceState.get(k)!).reduce((a, b) => (a < b ? a : b));
    if (min === BigInt(0)) throw new Error("EmptyEdge");
    for (const k of keys) raceState.set(k, raceState.get(k)! - min);
    return "0xclear";
  },
  settleFromStake: async (p) => {
    const k = `${p.debtor}|${p.creditor}`;
    if (raceState.get(k)! === BigInt(0)) throw new Error("NothingToSettle");
    raceState.set(k, BigInt(0));
    return "0xslash";
  },
});
const [r1, r2] = await Promise.all([runOnce(raceCircle("Clearing")), runOnce(raceCircle("Clearing"))]);
assert.equal([...r1, ...r2].filter((a) => a.kind === "clear").length, 1);
assert.equal(raceState.get("A|B"), BigInt(0));
assert.equal(raceState.get("B|A"), BigInt(0));
assert.deepEqual(await runOnce(raceCircle("Clearing")), []);

const broken = fake("Clearing", graph);
broken.circle.clearCycle = async () => Promise.reject(new Error("WrongPhase\ntrace"));
assert.deepEqual(await runOnce(broken.circle), [{ kind: "error", epoch: 1, message: "WrongPhase" }]);
console.log("solver ok");
