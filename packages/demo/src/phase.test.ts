// bun src/phase.test.ts: the waiting and retry helpers, with a fake chain and no network.
import assert from "node:assert/strict";
import { isEstimateRevert, PHASE, retryEstimate, waitForPhase } from "./phase.js";

const sleeps: number[] = [];
const sleep = async (s: number) => { sleeps.push(s); };
const est = () => new Error('The contract function "settle" reverted with the following signature:\n0x1');

// the chain still says Clearing for three reads even though the local clock passed the boundary
let reads = [PHASE.Clearing, PHASE.Clearing, PHASE.Clearing, PHASE.Payment];
assert.equal(await waitForPhase({ read: async () => reads.shift()!, atLeast: PHASE.Payment, sleep, pollSeconds: 2 }), PHASE.Payment);
assert.deepEqual(sleeps, [2, 2, 2]);
assert.equal(reads.length, 0);

// already Payment or Final: no wait at all
sleeps.length = 0;
assert.equal(await waitForPhase({ read: async () => PHASE.Payment, atLeast: PHASE.Payment, sleep }), PHASE.Payment);
assert.equal(await waitForPhase({ read: async () => PHASE.Final, atLeast: PHASE.Payment, sleep }), PHASE.Final);
assert.equal(sleeps.length, 0);

// a chain that never gets there stops after maxPolls
await assert.rejects(waitForPhase({ read: async () => PHASE.Open, atLeast: PHASE.Payment, sleep, maxPolls: 3 }), /did not reach/);

// estimation reverts: two failures then success; backoff grows
sleeps.length = 0;
let n = 0;
assert.equal(await retryEstimate(async () => { if (++n < 3) throw est(); return "ok"; }, { sleep }), "ok");
assert.equal(n, 3);
assert.deepEqual(sleeps, [1, 2]);

// gives up after 3 tries
n = 0;
await assert.rejects(retryEstimate(async () => { n++; throw est(); }, { sleep }), /reverted/);
assert.equal(n, 3);

// a mined revert or any other error is never repeated (it may have moved funds)
n = 0;
await assert.rejects(retryEstimate(async () => { n++; throw new Error("alice pays bob 1 mUSD reverted"); }, { sleep }), /mUSD reverted/);
await assert.rejects(retryEstimate(async () => { n++; throw new Error("insufficient funds"); }, { sleep }), /insufficient/);
assert.equal(n, 2);

// stops retrying once the window is over
n = 0;
await assert.rejects(retryEstimate(async () => { n++; throw est(); }, { sleep, stillOpen: async () => false }), /reverted/);
assert.equal(n, 1);

assert.equal(isEstimateRevert(est()), true);
assert.equal(isEstimateRevert(new Error("alice pays bob 1 mUSD reverted")), false);
console.log("phase ok");
