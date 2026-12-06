// Waiting on the chain's own clock. The block time that Hashio serves can trail the local clock by several seconds, so a wait that
// counts local seconds starts too early and the first calls revert with WrongPhase at gas estimation.
export const PHASE = { NotStarted: 0, Open: 1, Clearing: 2, Payment: 3, Final: 4 } as const;
type Sleep = (seconds: number) => Promise<unknown>;

/** Polls `read` (the circle's phaseOf for one epoch) until it reports `atLeast` or later; returns the phase seen. */
export async function waitForPhase(o: { read: () => Promise<number>; atLeast: number; sleep: Sleep; pollSeconds?: number; maxPolls?: number }): Promise<number> {
  for (let polls = 0; ; polls++) {
    const phase = await o.read();
    if (phase >= o.atLeast) return phase;
    if (polls >= (o.maxPolls ?? 600)) throw new Error(`phase ${phase} did not reach ${o.atLeast} after ${polls} reads`);
    await o.sleep(o.pollSeconds ?? 2);
  }
}

/** True for a revert found while estimating gas, before any transaction was sent (safe to repeat). A mined revert is not one. */
export function isEstimateRevert(e: unknown): boolean {
  const text = e instanceof Error ? e.message : String(e);
  return /The contract function ".*" reverted|execution reverted|gas required exceeds|estimateGas/i.test(text);
}

/** Repeats `run` when it fails at gas estimation, at most `tries` times with a short growing pause, and only while `stillOpen` holds. */
export async function retryEstimate<T>(run: () => Promise<T>, o: { sleep: Sleep; tries?: number; backoffSeconds?: number; stillOpen?: () => Promise<boolean>; onRetry?: (attempt: number, e: unknown) => void }): Promise<T> {
  const tries = o.tries ?? 3;
  for (let attempt = 1; ; attempt++) {
    try { return await run(); } catch (e) {
      if (attempt >= tries || !isEstimateRevert(e)) throw e;
      if (o.stillOpen && !(await o.stillOpen())) throw e;
      o.onRetry?.(attempt, e);
      await o.sleep((o.backoffSeconds ?? 1) * attempt);
    }
  }
}
