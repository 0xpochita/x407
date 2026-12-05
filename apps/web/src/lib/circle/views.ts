// Pure views of the circle. Token amounts are bigint here and decimal strings (6 decimals) in JSON.
export const PHASES = ["NotStarted", "Open", "Clearing", "Payment", "Final"] as const;
export type Phase = (typeof PHASES)[number];

export type CircleEvent = { name: string; args: Record<string, unknown>; txHash: string };
export type Edge = { debtor: string; creditor: string; cumulative: bigint; cleared: bigint; paid: bigint; nonce: bigint };

const ZERO = BigInt(0);
export const remainingOf = (e: Edge) => e.cumulative - e.cleared - e.paid;

/** Debtor/creditor pairs that registered at least one voucher in the epoch. */
export function pairsOf(events: CircleEvent[], epoch: number) {
  const pairs = new Map<string, { debtor: string; creditor: string }>();
  for (const e of events) {
    if (e.name !== "VoucherRegistered" || Number(e.args.epoch) !== epoch) continue;
    const debtor = String(e.args.debtor);
    const creditor = String(e.args.creditor);
    pairs.set(`${debtor}|${creditor}`.toLowerCase(), { debtor, creditor });
  }
  return [...pairs.values()];
}

export const activeEpochs = (events: CircleEvent[]) => [...new Set(events.filter((e) => e.name === "VoucherRegistered").map((e) => Number(e.args.epoch)))].sort((a, b) => b - a);

export const MEMBER_STATUS = ["None", "Pending", "Active", "Suspended"] as const;

export const edgeJson = (e: Edge) => ({ debtor: e.debtor, creditor: e.creditor, cumulative: String(e.cumulative), cleared: String(e.cleared), paid: String(e.paid), remaining: String(remainingOf(e)), nonce: Number(e.nonce) });

/** Totals of an epoch. clearedRatio = share of the signed debt removed by cycles, 4 decimals, null without debt. */
export function totalsOf(edges: Edge[], events: CircleEvent[], epoch: number) {
  const sum = (f: (e: Edge) => bigint) => edges.reduce((s, e) => s + f(e), ZERO);
  const gross = sum((e) => e.cumulative);
  const cleared = sum((e) => e.cleared);
  // The contract marks a defaulted edge as paid even when part of it is lost, so money is counted from the events.
  const total = (name: string, field = "amount") => events.filter((e) => e.name === name && Number(e.args.epoch) === epoch).reduce((s, e) => s + BigInt(String(e.args[field])), ZERO);
  return {
    gross: String(gross),
    cleared: String(cleared),
    paid: String(total("Paid")),
    slashed: String(total("Slashed")),
    fromReserve: String(total("ReserveUsed")),
    shortfall: String(total("Slashed", "shortfall")),
    remaining: String(sum(remainingOf)),
    clearedRatio: gross === ZERO ? null : Number((cleared * BigInt(10_000)) / gross) / 10_000,
  };
}

/** Debtors whose edge was taken from stake or reserve in the epoch. */
export const defaultersOf = (events: CircleEvent[], epoch: number) => new Set(events.filter((e) => e.name === "Slashed" && Number(e.args.epoch) === epoch).map((e) => String(e.args.debtor).toLowerCase()));

/** One line per participant of the 207 report: 200 nothing owed, 202 not due yet, 402 pay now, 409 overdue or defaulted. */
export function memberLines(edges: Edge[], phase: Phase, defaulters = new Set<string>()) {
  const lines = new Map<string, { address: string; owes: bigint; owed: bigint }>();
  const line = (address: string) => {
    const k = address.toLowerCase();
    if (!lines.has(k)) lines.set(k, { address, owes: ZERO, owed: ZERO });
    return lines.get(k)!;
  };
  for (const e of edges) {
    line(e.debtor).owes += remainingOf(e);
    line(e.creditor).owed += remainingOf(e);
  }
  return [...lines.values()].map((l) => ({
    address: l.address,
    status: defaulters.has(l.address.toLowerCase()) ? 409 : l.owes === ZERO ? 200 : phase === "Payment" ? 402 : phase === "Final" ? 409 : 202,
    owes: String(l.owes),
    owed: String(l.owed),
  }));
}

const AUDITED = new Set(["CycleCleared", "Paid", "Slashed", "ReserveUsed"]);

/** Clearing and settlement events without an HCS audit message, one per transaction and event name. */
export function unlogged(events: CircleEvent[], logged: Set<string>) {
  const out = new Map<string, { name: string; epoch: number; txHash: string }>();
  for (const e of events) {
    const k = `${e.name}:${e.txHash}`;
    if (AUDITED.has(e.name) && !logged.has(k)) out.set(k, { name: e.name, epoch: Number(e.args.epoch), txHash: e.txHash });
  }
  return [...out.values()];
}
