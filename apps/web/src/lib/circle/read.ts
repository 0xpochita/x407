// Server-only reads of the circle on Hedera testnet EVM. Event history comes from the mirror node.
import { createPublicClient, decodeEventLog, defineChain, http, type Address, type Hex } from "viem";
import { EngineError } from "../data/engine";
import { mirror } from "../data/hedera";
import { retryRead } from "../data/retry";
import { circleAbi } from "./abi";
import { activeEpochs, defaultersOf, edgeJson, MEMBER_STATUS, memberLines, pairsOf, PHASES, totalsOf, type CircleEvent, type Edge } from "./views";

const chain = defineChain({ id: 296, name: "Hedera testnet", nativeCurrency: { name: "HBAR", symbol: "HBAR", decimals: 18 }, rpcUrls: { default: { http: ["https://testnet.hashio.io/api"] } } });
const meta = { chainId: 296, decimals: 6 };

function open() {
  const address = process.env.X407_CIRCLE_ADDRESS?.trim() as Address | undefined;
  // No stand-in data: without a deployed circle there is nothing to report.
  if (!address) throw new EngineError("Circle is not deployed or X407_CIRCLE_ADDRESS is not set", 503);
  const client = createPublicClient({ chain, transport: http(process.env.HEDERA_RPC_URL || undefined, { batch: true }) });
  return { address, client, base: { address, abi: circleAbi } as const };
}

type MirrorLog = { data: Hex; topics: Hex[]; transaction_hash: string };

export async function circleEvents(): Promise<CircleEvent[]> {
  const { address } = open();
  const out: CircleEvent[] = [];
  let next: string | null = `/api/v1/contracts/${address}/results/logs?order=asc&limit=100`;
  while (next) {
    const page: { logs: MirrorLog[]; links?: { next?: string | null } } | null = await mirror(next);
    if (!page) break;
    for (const log of page.logs) {
      try {
        const d = decodeEventLog({ abi: circleAbi, data: log.data, topics: log.topics as [Hex, ...Hex[]] });
        out.push({ name: d.eventName, args: d.args as unknown as Record<string, unknown>, txHash: log.transaction_hash });
      } catch {
        // not an event of this interface
      }
    }
    next = page.links?.next ?? null;
  }
  return out;
}

async function edgesOf(events: CircleEvent[], epoch: number): Promise<Edge[]> {
  const { client, base } = open();
  return Promise.all(
    pairsOf(events, epoch).map(async (p) => {
      const e = await client.readContract({ ...base, functionName: "edge", args: [BigInt(epoch), p.debtor as Address, p.creditor as Address] });
      return { ...p, ...e };
    }),
  );
}

export async function currentEpoch() {
  const { client, base } = open();
  return Number(await client.readContract({ ...base, functionName: "currentEpoch" }));
}

export async function isMember(member: Address) {
  const { client, base } = open();
  return client.readContract({ ...base, functionName: "isMember", args: [member] });
}

async function phaseOf(epoch: number) {
  const { client, base } = open();
  return PHASES[await client.readContract({ ...base, functionName: "phaseOf", args: [BigInt(epoch)] })];
}

async function epochNumber(raw: string) {
  const top = await currentEpoch();
  if (raw === "current") return top;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > top) throw new EngineError("Unknown epoch", 404);
  return n;
}

export async function overview() {
  const { address, client, base } = open();
  const [owner, token, genesis, epochLength, clearingWindow, paymentWindow, params, reserve, epoch, memberCount] = await Promise.all([
    client.readContract({ ...base, functionName: "owner" }),
    client.readContract({ ...base, functionName: "token" }),
    client.readContract({ ...base, functionName: "genesis" }),
    client.readContract({ ...base, functionName: "epochLength" }),
    client.readContract({ ...base, functionName: "clearingWindow" }),
    client.readContract({ ...base, functionName: "paymentWindow" }),
    client.readContract({ ...base, functionName: "params" }),
    client.readContract({ ...base, functionName: "reserveFund" }),
    currentEpoch(),
    client.readContract({ ...base, functionName: "memberCount" }),
  ]);
  return {
    ...meta,
    circle: address,
    token,
    params: { limitBps: params.limitBps, growthBps: params.growthBps, feeBps: params.feeBps, cap: String(params.cap) },
    reserveFund: String(reserve),
    admission: (BigInt(owner) === BigInt(0) ? "open" : "gated") as "open" | "gated",
    members: Number(memberCount),
    genesis: Number(genesis),
    windows: { open: Number(epochLength), clearing: Number(clearingWindow), payment: Number(paymentWindow) },
    currentEpoch: epoch,
    phase: epoch ? await phaseOf(epoch) : "NotStarted",
  };
}

export async function members() {
  const { address, client, base } = open();
  const count = Number(await client.readContract({ ...base, functionName: "memberCount" }));
  const list = await Promise.all(
    Array.from({ length: count }, async (_, i) => {
      const member = await client.readContract({ ...base, functionName: "memberAt", args: [BigInt(i)] });
      const status = await client.readContract({ ...base, functionName: "statusOf", args: [member] });
      const [stake, limit, exposure, headroom, settled] = await Promise.all(
        (["stakeOf", "creditLimit", "exposure", "headroom", "settledHistoryOf"] as const).map((functionName) => client.readContract({ ...base, functionName, args: [member] })),
      );
      return { address: member, status: MEMBER_STATUS[status], settledHistory: String(settled), stake: String(stake), creditLimit: String(limit), exposure: String(exposure), headroom: String(headroom) };
    }),
  );
  return { ...meta, circle: address, members: list };
}

export async function vouchers(raw: string | null) {
  const epoch = await epochNumber(raw ?? "current");
  const edges = await edgesOf(await circleEvents(), epoch);
  return { ...meta, circle: open().address, epoch, vouchers: edges.map(edgeJson) };
}

export async function epochs(prefetched?: CircleEvent[]) {
  const events = prefetched ?? (await circleEvents());
  const top = await currentEpoch();
  const wanted = [...new Set([top, ...activeEpochs(events)])].filter(Boolean).slice(0, 20);
  const list = await Promise.all(wanted.map(async (epoch) => ({ epoch, phase: await phaseOf(epoch), ...totalsOf(await edgesOf(events, epoch), events, epoch) })));
  return { ...meta, circle: open().address, currentEpoch: top, epochs: list };
}

export async function epochReport(raw: string, prefetched?: CircleEvent[]) {
  const epoch = await epochNumber(raw);
  const events = prefetched ?? (await circleEvents());
  const [phase, edges] = await Promise.all([phaseOf(epoch), edgesOf(events, epoch)]);
  const { client, base } = open();
  const lines = await Promise.all(
    memberLines(edges, phase, defaultersOf(events, epoch)).map(async (l) => ({ ...l, netPosition: String(await client.readContract({ ...base, functionName: "netPositionOf", args: [BigInt(epoch), l.address as Address] })) })),
  );
  const losses = await Promise.all(
    edges.map(async (e) => ({ debtor: e.debtor, creditor: e.creditor, amount: await client.readContract({ ...base, functionName: "lossOf", args: [BigInt(epoch), e.debtor as Address, e.creditor as Address] }) })),
  );
  const cycles = events
    .filter((e) => e.name === "CycleCleared" && Number(e.args.epoch) === epoch)
    .map((e) => ({ solver: String(e.args.solver), members: e.args.members as string[], amount: String(e.args.amount), txHash: e.txHash }));
  return { ...meta, circle: open().address, epoch, phase, totals: totalsOf(edges, events, epoch), members: lines, edges: edges.map(edgeJson), losses: losses.filter((l) => l.amount > BigInt(0)).map((l) => ({ ...l, amount: String(l.amount) })), cycles };
}

/** Combined read for the console snapshot: reuses one event scan and maps member EVM addresses to Hedera account IDs. */
export async function circleSnapshot() {
  const [ov, mem, events] = await Promise.all([overview(), members(), circleEvents()]);
  const [ep, mappedMembers] = await Promise.all([
    epochs(events),
    Promise.all(
      mem.members.map(async (m) => {
        const found = await mirror<{ account?: string }>(`/api/v1/accounts/${m.address}?transactions=false`).catch(() => null);
        return { ...m, ...(found?.account && { hederaAccount: found.account }) };
      }),
    ),
  ]);
  const pick =
    ep.epochs.find((e) => BigInt(e.cleared) > BigInt(0) || BigInt(e.slashed) > BigInt(0)) ??
    ep.epochs.find((e) => BigInt(e.gross) > BigInt(0)) ??
    ep.epochs[0];
  const need207 = pick?.epoch !== 207 && ep.epochs.some((e) => e.epoch === 207 && BigInt(e.cleared) > BigInt(0));
  const report = pick && pick.epoch > 0 ? await retryRead(() => epochReport(String(pick.epoch), events), { attempts: 3, delayMs: 450 }) : null;
  const report207 = need207
    ? await retryRead(() => epochReport("207", events), { attempts: 3, delayMs: 450 }).catch(() => null)
    : null;
  const reports: Record<number, Awaited<ReturnType<typeof epochReport>>> = {};
  if (report) reports[report.epoch] = report;
  if (report207) reports[207] = report207;
  return { overview: ov, members: mappedMembers, epochs: ep.epochs, report, reports };
}
