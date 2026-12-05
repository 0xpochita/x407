import { APPROVAL_THRESHOLD, MAX_PRINCIPAL, type Agent, type LedgerEntry } from "./mock";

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
