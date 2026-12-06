import assert from "node:assert/strict";
import { EngineError } from "./engine";
import { retryRead } from "./retry";
import { invalidateSnapshot, loadSnapshot, state } from "./snapshot-cache";
import type { Snapshot } from "./types";

const snap = (errors: string[] = []) => ({ errors, now: "t" }) as unknown as Snapshot;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// One load at a time: concurrent callers share it.
{
  let calls = 0;
  const read = async () => (calls++, await wait(10), snap());
  const [a, b] = await Promise.all([loadSnapshot(read), loadSnapshot(read)]);
  assert.equal(calls, 1);
  assert.equal(a, b);
  assert.ok(state.slot, "a clean snapshot is kept");
}

// A snapshot with read errors is returned but never kept, so the red banner cannot stick.
{
  invalidateSnapshot();
  const bad = snap(["circle protocol unavailable"]);
  assert.equal(await loadSnapshot(async () => bad), bad);
  assert.equal(state.slot, null);
}

// A write during a load: the old result goes to its callers but is not stored.
{
  invalidateSnapshot();
  const pending = loadSnapshot(async () => (await wait(20), snap()));
  invalidateSnapshot();
  await pending;
  assert.equal(state.slot, null);
  assert.equal(state.inflight, null);
}

// Retry: a flaky read gets a second try; intended engine errors and writes of the caller's choice are not retried.
{
  let n = 0;
  assert.equal(await retryRead(async () => (++n < 2 ? Promise.reject(new Error("Upstream")) : "ok"), { delayMs: 1 }), "ok");
  assert.equal(n, 2);
  let m = 0;
  await assert.rejects(retryRead(async () => (m++, Promise.reject(new EngineError("bad input", 400))), { delayMs: 1 }), /bad input/);
  assert.equal(m, 1);
  let k = 0;
  await assert.rejects(retryRead(async () => (k++, Promise.reject(new Error("down"))), { attempts: 2, delayMs: 1 }), /down/);
  assert.equal(k, 2);
}

console.log("snapshot cache ok");
