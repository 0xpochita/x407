// Hedera testnet EVM implementation of Circle. Events come from the mirror node (no block-range limit).
import { createPublicClient, createWalletClient, decodeEventLog, defineChain, http, parseAbi, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import type { Circle, Pair, Phase } from "./run.js";

// Written from IX407Circle. Swap for the build output once packages/contracts publishes it.
export const abi = parseAbi([
  "event VoucherRegistered(uint64 indexed epoch, address indexed debtor, address indexed creditor, uint256 cumulative, uint64 nonce, uint256 increase)",
  "function phaseOf(uint64 epoch) view returns (uint8)",
  "function remaining(uint64 epoch, address debtor, address creditor) view returns (uint256)",
  "function clearCycle(uint64 epoch, address[] cycle) returns (uint256)",
  "function settleFromStake(uint64 epoch, address debtor, address creditor) returns (uint256)",
]);

const PHASES: Phase[] = ["NotStarted", "Open", "Clearing", "Payment", "Final"];

/** `pairs`: replaces the mirror node lookup. `pollMs`: receipt polling interval (a local chain needs far less than the default 4 s). `budgetWei`: stop sending once the estimated gas cost of a transaction would take the run past it (1 HBAR = 1e18). */
export type Config = { circle: Address; privateKey: Hex; rpcUrl?: string; mirrorUrl?: string; budgetWei?: bigint; pairs?: () => Promise<Pair[]>; pollMs?: number };
export class OverBudget extends Error {}

export function chainCircle(config: Config): Circle & { spentWei(): bigint } {
  const rpc = config.rpcUrl || "https://testnet.hashio.io/api";
  const mirror = config.mirrorUrl || "https://testnet.mirrornode.hedera.com";
  const chain = defineChain({ id: 296, name: "Hedera testnet", nativeCurrency: { name: "HBAR", symbol: "HBAR", decimals: 18 }, rpcUrls: { default: { http: [rpc] } } });
  const account = privateKeyToAccount(config.privateKey);
  const reader = createPublicClient({ chain, transport: http(rpc) });
  const wallet = createWalletClient({ account, chain, transport: http(rpc) });
  const base = { address: config.circle, abi } as const;

  let spent = BigInt(0);
  // Estimate before sending; the estimate also reverts, at no cost, when the call would fail.
  const guard = async (gas: bigint) => {
    const cost = gas * (await reader.getGasPrice());
    if (config.budgetWei !== undefined && spent + cost > config.budgetWei) throw new OverBudget("over the HBAR budget of this run");
    return cost;
  };
  const confirm = async (hash: Hex, estimate: bigint) => {
    const receipt = await reader.waitForTransactionReceipt({ hash, ...(config.pollMs ? { pollingInterval: config.pollMs } : {}) });
    spent += receipt.gasUsed * receipt.effectiveGasPrice || estimate;
    if (receipt.status !== "success") throw new Error(`Transaction ${hash} reverted`);
    return hash;
  };

  return {
    spentWei: () => spent,
    async pairs() {
      // A local chain has no mirror node: the caller supplies the pairs.
      if (config.pairs) return config.pairs();
      const out: Pair[] = [];
      let next: string | null = `/api/v1/contracts/${config.circle}/results/logs?order=asc&limit=100`;
      while (next) {
        const res: Response = await fetch(mirror + next);
        if (!res.ok) throw new Error(`Mirror node answered ${res.status}`);
        const page = (await res.json()) as { logs: { data: Hex; topics: Hex[] }[]; links?: { next?: string | null } };
        for (const log of page.logs) {
          try {
            const d = decodeEventLog({ abi, data: log.data, topics: log.topics as [Hex, ...Hex[]] });
            if (d.eventName === "VoucherRegistered") out.push({ epoch: Number(d.args.epoch), debtor: d.args.debtor, creditor: d.args.creditor });
          } catch {
            // another event of the circle
          }
        }
        next = page.links?.next ?? null;
      }
      return out;
    },
    phaseOf: async (epoch) => PHASES[await reader.readContract({ ...base, functionName: "phaseOf", args: [BigInt(epoch)] })]!,
    remaining: (p) => reader.readContract({ ...base, functionName: "remaining", args: [BigInt(p.epoch), p.debtor as Address, p.creditor as Address] }),
    // Simulate first so a call that would revert costs no gas.
    async clearCycle(epoch, members) {
      const { request } = await reader.simulateContract({ ...base, account, functionName: "clearCycle", args: [BigInt(epoch), members as Address[]] });
      const gas = await reader.estimateContractGas({ ...base, account, functionName: "clearCycle", args: [BigInt(epoch), members as Address[]] });
      const estimate = await guard(gas); // before sending: a call over budget must cost nothing
      return confirm(await wallet.writeContract(request), estimate);
    },
    async settleFromStake(p) {
      const { request } = await reader.simulateContract({ ...base, account, functionName: "settleFromStake", args: [BigInt(p.epoch), p.debtor as Address, p.creditor as Address] });
      const gas = await reader.estimateContractGas({ ...base, account, functionName: "settleFromStake", args: [BigInt(p.epoch), p.debtor as Address, p.creditor as Address] });
      const estimate = await guard(gas); // before sending: a call over budget must cost nothing
      return confirm(await wallet.writeContract(request), estimate);
    },
  };
}
