// Server-only: the JSON bodies of /api/circle/*.
import type { Address } from "viem";
import { EngineError } from "../data/engine";
import { circleAbi } from "./abi";
import { readCircle } from "./chain";
import { committedOf, DECIMALS, dealsOf, edgesOf, memberAddresses, memberLine, MEMBER_STATUS, netting, PHASES } from "./model";

const links = { network: "hedera-testnet", chainId: 296, decimals: DECIMALS };
type Circle = Awaited<ReturnType<typeof readCircle>>;

const epochInfo = (c: Circle, epoch: number) => c.client.readContract({ address: c.circle, abi: circleAbi, functionName: "epochs", args: [BigInt(epoch)] });
const current = async (c: Circle) => Number(await c.client.readContract({ address: c.circle, abi: circleAbi, functionName: "currentEpoch" }));

export async function overview() {
  const c = await readCircle();
  const epoch = await current(c);
  const [info, params, token] = await Promise.all([
    epochInfo(c, epoch),
    c.client.readContract({ address: c.circle, abi: circleAbi, functionName: "params" }),
    c.client.readContract({ address: c.circle, abi: circleAbi, functionName: "token" }),
  ]);
  const last = c.events.findLast((e) => e.name === "EpochCommitted");
  return {
    ...links,
    circle: c.circle,
    escrow: c.escrow,
    token,
    members: memberAddresses(c.events).length,
    currentEpoch: epoch,
    phase: PHASES[info.phase],
    cutoffAt: Number(info.cutoffAt),
    limitRatioBps: params.limitRatioBps,
    lastCleared: last ? { epoch: Number(last.args.epoch), ...committedOf(c.events, Number(last.args.epoch)) } : null,
  };
}

export async function members() {
  const c = await readCircle();
  const epoch = BigInt(await current(c));
  const list = await Promise.all(
    memberAddresses(c.events).map(async (address) => {
      const [m, headroom, limit] = await Promise.all([
        c.client.readContract({ address: c.circle, abi: circleAbi, functionName: "members", args: [address as Address] }),
        c.client.readContract({ address: c.circle, abi: circleAbi, functionName: "headroom", args: [address as Address] }),
        c.client.readContract({ address: c.circle, abi: circleAbi, functionName: "limitOf", args: [address as Address, epoch] }),
      ]);
      return { address, status: MEMBER_STATUS[m.status], stake: m.stake.toString(), limit: limit.toString(), outstandingDebt: m.outstandingDebt.toString(), headroom: headroom.toString() };
    }),
  );
  return { ...links, circle: c.circle, members: list };
}

export async function vouchers(epochParam: string | null) {
  const c = await readCircle();
  const epoch = await resolve(c, epochParam ?? "current");
  return { ...links, circle: c.circle, epoch, pairs: edgesOf(c.events, epoch) };
}

async function resolve(c: Circle, raw: string) {
  const top = await current(c);
  if (raw === "current") return top;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > top) throw new EngineError("Unknown epoch", 404);
  return n;
}

export async function epochList() {
  const c = await readCircle();
  const top = await current(c);
  const epochs = await Promise.all(
    Array.from({ length: Math.min(top, 20) }, (_, i) => top - i).map(async (epoch) => {
      const info = await epochInfo(c, epoch);
      return { epoch, phase: PHASES[info.phase], participants: info.participants, committed: committedOf(c.events, epoch) };
    }),
  );
  return { ...links, circle: c.circle, epochs };
}

export async function epochReport(raw: string) {
  const c = await readCircle();
  const epoch = await resolve(c, raw);
  const info = await epochInfo(c, epoch);
  const edges = edgesOf(c.events, epoch);
  const { gross, net } = netting(edges);
  const lines = await Promise.all(
    [...net.keys()].sort().map(async (address) => {
      const p = await c.client.readContract({ address: c.circle, abi: circleAbi, functionName: "positions", args: [BigInt(epoch), address as Address] });
      return memberLine(address, p, net.get(address)!, info.hasProposal);
    }),
  );
  const proposal = c.events.findLast((e) => e.name === "ClearingSubmitted" && Number(e.args.epoch) === epoch);
  return {
    ...links,
    circle: c.circle,
    epoch,
    phase: PHASES[info.phase],
    edgesHash: info.edgesHash,
    grossVouchers: gross.toString(),
    netLocked: info.hasProposal,
    proposal: proposal ? { solver: String(proposal.args.solver), txHash: proposal.txHash } : null,
    committed: committedOf(c.events, epoch),
    edges,
    members: lines,
  };
}

export async function escrowList() {
  const c = await readCircle();
  return { ...links, escrow: c.escrow, deals: dealsOf(c.events) };
}
