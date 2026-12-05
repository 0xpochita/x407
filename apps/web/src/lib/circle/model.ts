// Pure views of the barter circle, built from contract events and getters. Amounts are strings in token units (6 decimals).
export const PHASES = ["Open", "Clearing", "PaymentWindow", "Finalized"] as const;
export const MEMBER_STATUS = ["None", "Pending", "Active", "Suspended", "Exited"] as const;
export const POSITION_STATUS = ["None", "Due", "Paid", "Defaulted", "Claimable", "Claimed"] as const;
export const ESCROW_STATUS = ["None", "Locked", "Completed", "Cancelled"] as const;
export const DECIMALS = 6;

export type CircleEvent = { name: string; args: Record<string, unknown>; txHash: string; ts: string };

const str = (v: unknown) => String(v);
const key = (a: unknown) => String(a).toLowerCase();

export const memberAddresses = (events: CircleEvent[]) => [...new Map(events.filter((e) => e.name === "Joined").map((e) => [key(e.args.member), str(e.args.member)])).values()];

/** One edge per (debtor, creditor): vouchers are cumulative, so the last one of the epoch counts. */
export function edgesOf(events: CircleEvent[], epoch: number) {
  const pairs = new Map<string, { debtor: string; creditor: string; amount: string; nonce: number; assetRef: string; txHash: string }>();
  for (const e of events) {
    if (e.name !== "VoucherRegistered" || Number(e.args.epoch) !== epoch) continue;
    const a = e.args;
    pairs.set(`${key(a.debtor)}|${key(a.creditor)}`, { debtor: str(a.debtor), creditor: str(a.creditor), amount: str(a.cumulative), nonce: Number(a.nonce), assetRef: str(a.assetRef), txHash: e.txHash });
  }
  return [...pairs.values()];
}

/** Gross trade of the epoch and the net of every participant (incoming minus outgoing). */
export function netting(edges: { debtor: string; creditor: string; amount: string }[]) {
  const net = new Map<string, bigint>();
  let gross = BigInt(0);
  for (const e of edges) {
    const v = BigInt(e.amount);
    gross += v;
    net.set(key(e.debtor), (net.get(key(e.debtor)) ?? BigInt(0)) - v);
    net.set(key(e.creditor), (net.get(key(e.creditor)) ?? BigInt(0)) + v);
  }
  return { gross, net };
}

/** Share of the trade value that cycles removed; null without trade. Only EpochCommitted numbers are used. */
export function clearedRatio(tradeValue: bigint, cashMoved: bigint) {
  if (tradeValue <= BigInt(0) || cashMoved > tradeValue) return null;
  const cashBps = (cashMoved * BigInt(20_000) + tradeValue) / (BigInt(2) * tradeValue);
  return Number(BigInt(10_000) - cashBps) / 10_000;
}

export const committedOf = (events: CircleEvent[], epoch: number) => {
  const e = events.findLast((x) => x.name === "EpochCommitted" && Number(x.args.epoch) === epoch);
  return e ? { tradeValue: str(e.args.tradeValue), cashMoved: str(e.args.cashMoved), clearedRatio: clearedRatio(BigInt(str(e.args.tradeValue)), BigInt(str(e.args.cashMoved))), txHash: e.txHash } : null;
};

/** Per-member line of the 207-style clearing report. */
export function memberLine(address: string, position: { net: bigint; status: number }, provisionalNet: bigint, netLocked: boolean) {
  const state = POSITION_STATUS[position.status] ?? "None";
  const net = netLocked ? position.net : provisionalNet;
  // 200 nothing left to pay, 202 waiting for the clearing proposal, 402 net still due, 409 covered from stake.
  const status = !netLocked ? 202 : state === "Due" ? 402 : state === "Defaulted" ? 409 : 200;
  return { address, status, position: state, net: net.toString() };
}

export function dealsOf(events: CircleEvent[]) {
  return events
    .filter((e) => e.name === "AssetLocked")
    .map((e) => {
      const a = e.args;
      const end = events.find((x) => (x.name === "EscrowCompleted" || x.name === "EscrowCancelled") && str(x.args.dealId) === str(a.dealId));
      return { dealId: str(a.dealId), seller: str(a.seller), buyer: str(a.buyer), assetContract: str(a.assetContract), tokenId: str(a.tokenId), amount: str(a.amount), epoch: Number(a.epoch), expiry: Number(a.expiry), status: end ? (end.name === "EscrowCompleted" ? "Completed" : "Cancelled") : "Locked", lockTx: e.txHash, endTx: end?.txHash ?? null };
    });
}

const EPOCH_EVENTS = new Set(["EpochClosed", "ClearingSubmitted", "EpochCommitted", "EpochFinalized"]);

/** Epoch events that have no HCS audit message yet. */
export function unloggedEpochEvents(events: CircleEvent[], logged: Set<string>) {
  return events.filter((e) => EPOCH_EVENTS.has(e.name) && !logged.has(`${e.name}:${e.txHash}`)).map((e) => ({ name: e.name, epoch: Number(e.args.epoch), txHash: e.txHash }));
}
