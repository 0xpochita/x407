// Short in-memory cache for the READ-ONLY live snapshot. State only; the reader is getSnapshot() in ./index.ts.
// Every write the app makes (HCS message, ENS record, HBAR transfer, chain write) calls invalidateSnapshot(), so a page
// loaded after a write on the same instance never shows the old data. Other server instances catch up within FRESH_MS + STALE_MS.
import type { Snapshot } from "./types";

export const FRESH_MS = 10_000; // served as is
export const STALE_MS = 60_000; // served at once while a refresh runs in the background; older than this is awaited

type Slot = { at: number; value: Snapshot };
export const state: { slot: Slot | null; inflight: Promise<Snapshot> | null; generation: number } = { slot: null, inflight: null, generation: 0 };

export function invalidateSnapshot() {
  state.generation++;
  state.slot = null;
  state.inflight = null;
}

/** One load at a time. A result computed before an invalidation is returned to its callers but never stored. Snapshots with read errors are not stored. */
export function loadSnapshot(read: () => Promise<Snapshot>): Promise<Snapshot> {
  if (state.inflight) return state.inflight;
  const generation = state.generation;
  const p: Promise<Snapshot> = read()
    .then((value) => {
      if (generation === state.generation && value.errors.length === 0) state.slot = { at: Date.now(), value };
      return value;
    })
    .finally(() => {
      if (state.inflight === p) state.inflight = null;
    });
  state.inflight = p;
  return p;
}
