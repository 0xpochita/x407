// Server-only reads of the barter circle on Hedera EVM testnet. Logs come from the mirror node (no block-range limit).
import { createPublicClient, decodeEventLog, defineChain, http, type Address, type Hex } from "viem";
import { EngineError } from "../data/engine";
import { mirror } from "../data/hedera";
import { circleAbi, escrowAbi } from "./abi";
import type { CircleEvent } from "./model";

const hedera = defineChain({ id: 296, name: "Hedera testnet", nativeCurrency: { name: "HBAR", symbol: "HBAR", decimals: 18 }, rpcUrls: { default: { http: ["https://testnet.hashio.io/api"] } } });

export function circleConfig() {
  const circle = process.env.X407_CIRCLE_ADDRESS?.trim() as Address | undefined;
  // No mock fallback: without a deployed circle there is nothing to report.
  if (!circle) throw new EngineError("Barter circle is not deployed or X407_CIRCLE_ADDRESS is not set", 503);
  return { circle };
}

export const client = () => createPublicClient({ chain: hedera, transport: http(process.env.HEDERA_RPC_URL || undefined, { batch: true }) });

type MirrorLog = { data: Hex; topics: Hex[]; timestamp: string; transaction_hash: string; index: number };

async function logs(address: string, abi: typeof circleAbi | typeof escrowAbi) {
  const out: (CircleEvent & { order: string })[] = [];
  let next: string | null = `/api/v1/contracts/${address}/results/logs?order=asc&limit=100`;
  while (next) {
    const page: { logs: MirrorLog[]; links?: { next?: string | null } } | null = await mirror(next);
    if (!page) break;
    for (const l of page.logs) {
      try {
        const d = decodeEventLog({ abi, data: l.data, topics: l.topics as [Hex, ...Hex[]] });
        out.push({ name: d.eventName as string, args: d.args as unknown as Record<string, unknown>, txHash: l.transaction_hash, ts: new Date(Number(l.timestamp) * 1000).toISOString(), order: `${l.timestamp}.${String(l.index).padStart(6, "0")}` });
      } catch {
        // an event that is not part of this interface
      }
    }
    next = page.links?.next ?? null;
  }
  return out;
}

export async function readCircle() {
  const { circle } = circleConfig();
  const c = client();
  const escrow = await c.readContract({ address: circle, abi: circleAbi, functionName: "escrow" });
  const [a, b] = await Promise.all([logs(circle, circleAbi), logs(escrow, escrowAbi)]);
  const events: CircleEvent[] = [...a, ...b].sort((x, y) => x.order.localeCompare(y.order));
  return { circle, escrow, events, client: c };
}
