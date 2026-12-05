// Single place that decides which adapters the app talks to.
import type { EnsAdapter, HcsAdapter, HederaAdapter, X402Adapter } from "./contracts";
import { createStubs } from "./stubs";

export type Adapters = { ens: EnsAdapter; hcs: HcsAdapter; hedera: HederaAdapter; x402: X402Adapter };

export const dataMode = (): "mock" | "live" => (process.env.X407_DATA === "live" ? "live" : "mock");

let cached: Adapters | null = null;

// Live mode never falls back to stubs: a missing adapter is an error, not fake data.
// Wire each factory here when its workstream lands (createEnsAdapter, createHederaAdapter, ...).
function live(): Adapters {
  const missing = (name: string) =>
    new Proxy({} as Record<string, unknown>, {
      get: (_t, key) => () => {
        throw new Error(`live ${name} adapter is not wired yet (${String(key)})`);
      },
    });
  return {
    ens: missing("ENS") as unknown as EnsAdapter,
    hcs: missing("HCS") as unknown as HcsAdapter,
    hedera: missing("Hedera") as unknown as HederaAdapter,
    x402: missing("x402") as unknown as X402Adapter,
  };
}

export function getAdapters(): Adapters {
  cached ??= dataMode() === "live" ? live() : createStubs();
  return cached;
}
