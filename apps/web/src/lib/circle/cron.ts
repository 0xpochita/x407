// Server-only: one scheduled pass over the recent epochs. Clearing window: clear cycles. After the Payment phase: settle what
// is still owed from stake, copy events to HCS, write limits and status to ENS. Every step is idempotent (the solver
// re-reads what remains and simulates first; HCS records and ENS values are only written when missing), and sending
// stops when the estimated gas of the next transaction would pass the budget of the run.
import { chainCircle } from "@x407/solver/chain";
import { runOnce } from "@x407/solver/run";
import { createPublicClient, defineChain, formatEther, http, type Address } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { EngineError } from "../data/engine";
import { logCircleEvents } from "./audit";
import { budgetWei, firstEpoch, relayerKey } from "./cron-config";
import { syncCircleEns } from "./ens-sync";
import { currentEpoch } from "./read";

let running = false;
const step = async <T>(fn: () => Promise<T>) => {
  try {
    return await fn();
  } catch (e) {
    return { error: e instanceof Error ? e.message.split("\n")[0] : String(e) };
  }
};

export async function runEpochCron() {
  const circle = process.env.X407_CIRCLE_ADDRESS?.trim() as Address | undefined;
  const key = relayerKey(process.env.X407_RELAYER_PRIVATE_KEY, process.env.HEDERA_PRIVATE_KEY);
  if (!circle || !key) throw new EngineError("X407_CIRCLE_ADDRESS or the relayer key is not set", 503);
  // Two overlapping runs in one instance would both estimate and send; the second one waits for the next tick.
  if (running) return { skipped: "a run is already in progress" };
  running = true;
  try {
    const rpcUrl = process.env.HEDERA_RPC_URL || "https://testnet.hashio.io/api";
    const reader = createPublicClient({ chain: defineChain({ id: 296, name: "Hedera testnet", nativeCurrency: { name: "HBAR", symbol: "HBAR", decimals: 18 }, rpcUrls: { default: { http: [rpcUrl] } } }), transport: http(rpcUrl) });
    const balance = await reader.getBalance({ address: privateKeyToAccount(key).address });
    const budget = budgetWei(process.env.X407_CRON_BUDGET_HBAR, balance);
    const epoch = await currentEpoch();
    const relay = chainCircle({ circle, privateKey: key, rpcUrl, budgetWei: budget });
    const actions = await runOnce(relay, { minEpoch: firstEpoch(epoch, process.env.X407_CRON_LOOKBACK) });
    const log = await step(logCircleEvents);
    const ens = process.env.X407_OWNER_PK ? await step(syncCircleEns) : { skipped: "X407_OWNER_PK is not set" };
    return { epoch, actions, spentHbar: formatEther(relay.spentWei()), budgetHbar: formatEther(budget), balanceHbar: formatEther(balance), log, ens };
  } finally {
    running = false;
  }
}
