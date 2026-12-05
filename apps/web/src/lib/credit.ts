import { APPROVAL_THRESHOLD, MAX_PRINCIPAL, type Agent, type LedgerEntry, type Listing } from "./mock";

export type Verdict = { ok: true } | { ok: false; reason: string };

export function decide(borrower: Agent, provider: Agent | undefined, amount: number): Verdict {
  if (borrower.status !== "active") return { ok: false, reason: `credit.status = ${borrower.status}` };
  if (!(amount > 0)) return { ok: false, reason: "Amount must be greater than 0" };
  if (amount > MAX_PRINCIPAL) return { ok: false, reason: `Exceeds the ${MAX_PRINCIPAL} HBAR principal cap` };
  if (borrower.used + amount > borrower.limit)
    return { ok: false, reason: `Open debt ${borrower.used} + ${amount} exceeds credit.limit ${borrower.limit}` };
  if (!provider) return { ok: false, reason: "Unknown provider" };
  if (provider.label === borrower.label || provider.team === borrower.team)
    return { ok: false, reason: "Anti-wash: provider is on the borrower's team" };
  if (provider.team === "x407") return { ok: false, reason: "Anti-wash: provider is an x407 agent" };
  return { ok: true };
}

export type Review = "auto" | "needs-approval" | "rejected";

export function review(currentLimit: number, proposedLimit: number): Review {
  if (proposedLimit > MAX_PRINCIPAL || proposedLimit > currentLimit * 1.5) return "rejected";
  if (proposedLimit > APPROVAL_THRESHOLD) return "needs-approval";
  return "auto";
}

export function margin(entries: LedgerEntry[], hcsFees: number) {
  const ext = entries.filter((e) => e.stream === "external-revenue");
  const fees = ext.filter((e) => e.type === "repay").reduce((s, e) => s + (e.fee ?? 0), 0);
  const inputs = ext.filter((e) => e.type === "input").reduce((s, e) => s + e.amount, 0) + hcsFees;
  const losses = ext.filter((e) => e.type === "default").reduce((s, e) => s + e.amount, 0);
  return { fees, inputs, losses, net: +(fees - inputs - losses).toFixed(2) };
}

export function matches(list: Agent[]) {
  const out: { seller: Agent; buyer: Agent }[] = [];
  for (const seller of list)
    for (const buyer of list) {
      const o = seller.offer;
      const w = buyer.want;
      if (!o || !w || seller.label === buyer.label || o.kind !== w.kind) continue;
      const same = o.kind === "service" ? o.title === w.title : o.token === w.token && (o.amount ?? 0) >= (w.amount ?? 0);
      if (same) out.push({ seller, buyer });
    }
  return out;
}

export type Leg = { from: string; to: string; what: string; revenue: boolean };

export type BarterPlan =
  | { ok: false; reason: string }
  | { ok: true; legs: Leg[]; valueA: number; valueB: number; gap: number; gapPayer: string | null; gapLoan: boolean; fees: number };

export const barterQty = (l: Listing) => (l.kind === "hts-nft" ? 1 : Math.min(l.amount ?? 1, 5));

export function barter(a: Agent, b: Agent, fee: number): BarterPlan {
  const oa = a.offer;
  const ob = b.offer;
  if (!oa || !ob) return { ok: false, reason: "Both agents need an x407.offer listing" };
  if (oa.kind === "service" || ob.kind === "service") return { ok: false, reason: "Only HTS tokens and NFTs can be bartered" };
  if (a.team === b.team) return { ok: false, reason: "Anti-wash: both parties are on the same team" };
  if (a.team === "x407" || b.team === "x407") return { ok: false, reason: "Anti-wash: x407 agents cannot barter" };
  if (oa.priceHbar === undefined || ob.priceHbar === undefined) return { ok: false, reason: "Missing price data for valuation" };
  const qa = barterQty(oa);
  const qb = barterQty(ob);
  const valueA = +(oa.priceHbar * qa).toFixed(2);
  const valueB = +(ob.priceHbar * qb).toFixed(2);
  const gap = +Math.abs(valueA - valueB).toFixed(2);
  const payer = gap === 0 ? null : valueA > valueB ? b : a;
  const receiver = payer === a ? b : a;
  const gapLoan = !!payer && payer.status === "active" && payer.used + gap <= payer.limit;
  if (payer && !gapLoan) return { ok: false, reason: `${payer.label} cannot cover the ${gap} HBAR gap within credit.limit` };
  const legs: Leg[] = [
    { from: a.label, to: b.label, what: `${qa} × ${oa.title} (${oa.token})`, revenue: false },
    { from: b.label, to: a.label, what: `${qb} × ${ob.title} (${ob.token})`, revenue: false },
    { from: a.label, to: "x407", what: `${fee} HBAR fee`, revenue: true },
    { from: b.label, to: "x407", what: `${fee} HBAR fee`, revenue: true },
  ];
  if (payer) legs.push({ from: "x407", to: receiver.label, what: `${gap} HBAR gap, billed to ${payer.label}`, revenue: false });
  return { ok: true, legs, valueA, valueB, gap, gapPayer: payer?.label ?? null, gapLoan, fees: fee * 2 };
}
