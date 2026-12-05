import assert from "node:assert/strict";
import { decide, margin, matches, review } from "./credit";
import { agents, findAgent, hcsFees, ledger } from "./mock";

const nimbus = findAgent("nimbus")!;
const lumen = findAgent("lumen")!;
const test = findAgent("test")!;
const self = findAgent("agent")!;

assert.deepEqual(decide(nimbus, lumen, 2), { ok: true });
assert.equal(decide(nimbus, lumen, 4).ok, false);
assert.equal(decide(nimbus, lumen, 21).ok, false);
assert.equal(decide(test, lumen, 1).ok, false);
assert.equal(decide(nimbus, nimbus, 1).ok, false);
assert.equal(decide(nimbus, self, 1).ok, false);
assert.equal(decide(nimbus, lumen, 0).ok, false);

assert.equal(review(6.25, 12), "rejected");
assert.equal(review(8, 11), "needs-approval");
assert.equal(review(5, 6), "auto");
assert.equal(review(15, 21), "rejected");

assert.deepEqual(margin(ledger, hcsFees), { fees: 2, inputs: 0.45, losses: 0, net: 1.55 });

const m = matches(agents).map((x) => `${x.seller.label}->${x.buyer.label}`);
assert.deepEqual(m.sort(), ["atlas->quill", "lumen->nimbus"]);

console.log("credit ok");
