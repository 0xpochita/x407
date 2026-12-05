// x407 business flows (PRD 6.1-6.4, 6.7). All state is derived from HCS and ENS.
import { barter, decide, review } from "../credit";
import { FEE_PER_LOAN, MAX_PRINCIPAL, type Agent, type Decision } from "../mock";
import type { Adapters } from "./adapters";
import { hbarToTinybar, tinybarToHbar, type CreditRecord, type HcsMessage, type HcsRecord, type HcsStream, type PaymentRequirements } from "./contracts";

export const START_LIMIT = 5;
export const START_SCORE = 50;
export const PARENT = "credit.x407.eth";

export class EngineError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

export type Config = {
  /** Accounts owned by the x407 team besides the operator account. */
  selfAccounts?: string[];
  /** Builder-owned borrower accounts: internal ledger only (F9.2). */
  internalAccounts?: string[];
  now?: () => Date;
};

export type Borrower = { label: string; account: string; team: string; url: string; stream: HcsStream };

const LABEL = /^[a-z0-9](?:[a-z0-9-]{1,30}[a-z0-9])?$/;
const ACCOUNT = /^0\.0\.\d+$/;
const round = (n: number) => +n.toFixed(8);
const party = (b: Borrower) => ({ label: b.label, account: b.account, team: b.team });

// ---- pure ledger derivations ------------------------------------------------

export function borrowersOf(records: HcsRecord[]) {
  const out = new Map<string, Borrower>();
  for (const r of records)
    if (r.type === "register" && r.borrower?.label && !out.has(r.borrower.label))
      out.set(r.borrower.label, { label: r.borrower.label, account: r.borrower.account, team: r.borrower.team ?? r.borrower.label, url: r.reason ?? "", stream: r.stream });
  return out;
}

const CLOSE = /^epoch (\d+) closed; due (\S+)$/;

export function epochsOf(records: HcsRecord[]) {
  const closed = records.flatMap((r) => {
    const m = r.type === "decision" && !r.borrower ? CLOSE.exec(r.reason ?? "") : null;
    return m ? [{ id: Number(m[1]), closedAt: r.ts, dueAt: m[2], seq: r.sequenceNumber }] : [];
  });
  return { closed, current: closed.length + 1 };
}

const of = (records: HcsRecord[], label: string) => records.filter((r) => r.borrower?.label === label);
const sum = (rs: HcsRecord[], f: (r: HcsRecord) => number | undefined) => rs.reduce((s, r) => s + (f(r) ?? 0), 0);

/** Open principal in HBAR: loans minus repaid and written-off principal. */
export function openDebt(records: HcsRecord[], label: string) {
  const mine = of(records, label);
  const lent = sum(mine.filter((r) => r.type === "loan"), (r) => r.amountTinybar);
  const settled = sum(mine.filter((r) => r.type === "repay" || r.type === "default"), (r) => r.amountTinybar);
  return tinybarToHbar(Math.max(0, lent - settled));
}

/** Unpaid loans that belong to already closed epochs (F3.2). */
export function billOf(records: HcsRecord[], label: string) {
  const { closed } = epochsOf(records);
  const last = closed.at(-1);
  if (!last) return null;
  const mine = of(records, label);
  const settledAt = Math.max(0, ...mine.filter((r) => r.type === "repay" || r.type === "default").map((r) => r.sequenceNumber));
  const loans = mine.filter((r) => r.type === "loan" && r.sequenceNumber > settledAt && r.epoch <= last.id);
  if (!loans.length) return null;
  const principalTinybar = sum(loans, (r) => r.amountTinybar);
  const feeTinybar = loans.length * hbarToTinybar(FEE_PER_LOAN);
  // The deadline is set by the first close that billed the oldest unpaid loan.
  const first = closed.find((c) => c.id >= loans[0].epoch)!;
  return { label, loans: loans.length, principalTinybar, feeTinybar, totalTinybar: principalTinybar + feeTinybar, epoch: last.id, closedAt: first.closedAt, dueAt: first.dueAt };
}

export function pendingDecisions(records: HcsRecord[], limits: Map<string, number>): Decision[] {
  const resolved = new Set(records.flatMap((r) => /^decision (\d+) (?:approved|rejected)/.exec(r.reason ?? "")?.[1] ?? []));
  const latest = new Map<string, HcsRecord>();
  for (const r of records) if (r.type === "decision" && r.proposal && r.borrower?.label) latest.set(r.borrower.label, r);
  return [...latest].flatMap(([label, r]) => {
    const currentLimit = limits.get(label);
    if (currentLimit === undefined || resolved.has(String(r.sequenceNumber))) return [];
    return [{ id: String(r.sequenceNumber), borrower: label, currentLimit, proposal: r.proposal! }];
  });
}

// ---- engine -------------------------------------------------------------------

export function createEngine(a: Adapters, cfg: Config = {}) {
  const now = cfg.now ?? (() => new Date());
  // Mirror-node reads lag behind publishes; keep our own messages until they show up.
  const unseen = new Map<number, HcsRecord>();
  const claimed = new Set<string>();
  let queue: Promise<unknown> = Promise.resolve();

  // Serialize money-moving flows so two requests cannot both pass the same limit check.
  const locked = <T>(fn: () => Promise<T>): Promise<T> => {
    const run = queue.then(fn, fn);
    queue = run.catch(() => {});
    return run;
  };

  const read = async () => {
    const seen = await a.hcs.read();
    for (const r of seen) unseen.delete(r.sequenceNumber);
    return [...seen, ...unseen.values()].sort((x, y) => x.sequenceNumber - y.sequenceNumber);
  };

  const publish = async (m: Omit<HcsMessage, "v" | "ts">) => {
    const msg: HcsMessage = { v: 1, ...m, ts: now().toISOString() };
    const res = await a.hcs.publish(msg);
    unseen.set(res.sequenceNumber, { ...msg, sequenceNumber: res.sequenceNumber, consensusTimestamp: msg.ts });
    return res;
  };

  const selfAccounts = () => new Set([a.hedera.accountId(), ...(cfg.selfAccounts ?? [])]);

  const asAgent = (b: Borrower, c: CreditRecord | null, used: number): Agent => ({
    label: b.label,
    name: `${b.label}.${PARENT}`,
    team: b.team,
    hederaAccount: c?.hederaAccount ?? b.account,
    limit: c?.limit ?? 0,
    used,
    score: c?.score ?? 0,
    status: c?.status ?? "defaulted",
    endpoint: c?.endpoint ?? b.url,
    context: c?.context ?? "",
    hue: ["#d4d4d4", "#525252"],
  });

  async function register(input: { label: string; team?: string; account: string; url: string }) {
    const label = String(input.label ?? "").trim().toLowerCase();
    const account = String(input.account ?? "").trim();
    const url = String(input.url ?? "").trim();
    const team = String(input.team ?? "").trim() || label;
    if (!LABEL.test(label) || label === "agent") throw new EngineError("label must be 2-32 characters of a-z, 0-9 or -");
    if (!ACCOUNT.test(account)) throw new EngineError("account must be a Hedera id like 0.0.1234");
    if (!/^https?:\/\/\S{3,200}$/.test(url)) throw new EngineError("url must be an http(s) URL");
    if (team.length > 60) throw new EngineError("team is too long");

    return locked(async () => {
      if (selfAccounts().has(account) || team.toLowerCase() === "x407") throw new EngineError("Accounts of the x407 team cannot register (F1.4)", 409);
      const known = borrowersOf(await read());
      if (known.has(label) || [...known.values()].some((b) => b.account === account)) throw new EngineError("Label or Hedera account is already registered", 409);
      if (await a.ens.getCredit(`${label}.${PARENT}`)) throw new EngineError("ENS name already exists", 409);

      const internal = label.startsWith("test") || (cfg.internalAccounts ?? []).includes(account);
      const stream: HcsStream = internal ? "internal-ledger" : "external-revenue";
      const ens = await a.ens.createSubname(label, { limit: START_LIMIT, score: START_SCORE, status: "active", hederaAccount: account, endpoint: url });
      const log = await publish({ type: "register", stream, epoch: epochsOf(await read()).current, borrower: { label, account, team }, reason: url });
      return { name: `${label}.${PARENT}`, limit: START_LIMIT, score: START_SCORE, status: "active" as const, stream, ensTxHashes: ens.txHashes, hcs: log };
    });
  }

  async function pay(input: { label: string; invoiceId: string; requirements: PaymentRequirements; origin?: "direct" | "marketplace" }) {
    const { requirements: req } = input;
    const invoiceId = String(input.invoiceId ?? "").trim();
    if (!invoiceId || invoiceId.length > 128) throw new EngineError("invoiceId is required (max 128 characters)");
    if (!req || req.scheme !== "exact" || !/^hedera[:-]testnet$/.test(req.network)) throw new EngineError('Only x402 "exact" on hedera testnet is supported');
    if (req.asset && req.asset !== "0.0.0" && req.asset !== "HBAR") throw new EngineError("Only HBAR is supported");
    if (!/^[1-9]\d{0,14}$/.test(req.maxAmountRequired)) throw new EngineError("maxAmountRequired must be a positive tinybar integer");
    if (!ACCOUNT.test(req.payTo)) throw new EngineError("payTo must be a Hedera account id");
    const tinybar = Number(req.maxAmountRequired);
    const amount = tinybarToHbar(tinybar);

    return locked(async () => {
      const records = await read();
      const borrowers = borrowersOf(records);
      const b = borrowers.get(input.label);
      if (!b) throw new EngineError("Unknown borrower. Register first.", 404);
      if (claimed.has(invoiceId) || records.some((r) => r.type === "loan" && r.invoiceId === invoiceId)) throw new EngineError("Invoice already paid", 409);

      // F2.2: limit and status come from ENS at request time.
      const credit = await a.ens.getCredit(`${b.label}.${PARENT}`);
      const borrower = asAgent(b, credit, openDebt(records, b.label));
      const match = [...borrowers.values()].find((p) => p.account === req.payTo);
      let provider = match && asAgent(match, null, 0);
      if (selfAccounts().has(req.payTo)) provider = { ...borrower, label: "agent", team: "x407", hederaAccount: req.payTo };
      if (req.payTo === borrower.hederaAccount || req.payTo === b.account) provider = borrower;

      const epoch = epochsOf(records).current;
      const base = { stream: b.stream, epoch, borrower: party(b), invoiceId, amountTinybar: tinybar };
      const overdue = billOf(records, b.label);
      const verdict = overdue && Date.parse(overdue.dueAt) < now().getTime() ? ({ ok: false, reason: "Previous bill is overdue" } as const) : decide(borrower, provider, amount);
      if (!verdict.ok) {
        await publish({ ...base, type: "decision", reason: `Rejected: ${verdict.reason}` });
        return { ok: false as const, reason: verdict.reason };
      }

      claimed.add(invoiceId);
      // A failed or unknown payment keeps the invoice claimed: it may have reached the network.
      const paid = await a.x402.pay(req, invoiceId);
      const log = await publish({ ...base, type: "loan", provider: { account: req.payTo, team: provider!.team }, feeTinybar: hbarToTinybar(FEE_PER_LOAN), txId: paid.txId, origin: input.origin === "marketplace" ? "marketplace" : "direct" });
      return { ok: true as const, txId: paid.txId, paymentHeader: paid.paymentHeader, amount, fee: FEE_PER_LOAN, openDebt: round(borrower.used + amount), limit: borrower.limit, hcs: log };
    });
  }

  async function closeEpoch(dueInSeconds = 24 * 3600) {
    if (!Number.isFinite(dueInSeconds) || dueInSeconds < 0 || dueInSeconds > 30 * 86400) throw new EngineError("dueInSeconds must be between 0 and 2592000");
    return locked(async () => {
      const id = epochsOf(await read()).current;
      const dueAt = new Date(now().getTime() + dueInSeconds * 1000).toISOString();
      await publish({ type: "decision", stream: "internal-ledger", epoch: id, reason: `epoch ${id} closed; due ${dueAt}` });
      const records = await read();
      const bills = [...borrowersOf(records).keys()].flatMap((l) => billOf(records, l) ?? []);
      return { epoch: id, dueAt, bills };
    });
  }

  async function bill(label: string) {
    const records = await read();
    if (!borrowersOf(records).has(label)) throw new EngineError("Unknown borrower", 404);
    const found = billOf(records, label);
    return found && { ...found, payTo: a.hedera.accountId() };
  }

  /** Mark a bill repaid only after the mirror node shows the payment (F3.3). */
  async function settleLocked(label: string) {
    const records = await read();
    const b = borrowersOf(records).get(label);
    if (!b) throw new EngineError("Unknown borrower", 404);
    const due = billOf(records, label);
    if (!due) return { ok: false as const, reason: "Nothing is owed" };
    const lastRepay = of(records, label).filter((r) => r.type === "repay").at(-1);
    const sinceIso = lastRepay && lastRepay.ts > due.closedAt ? lastRepay.ts : due.closedAt;
    const found = await a.hedera.findPayment({ from: b.account, to: a.hedera.accountId(), tinybar: due.totalTinybar, sinceIso });
    if (!found || records.some((r) => r.type === "repay" && r.txId === found.txId)) return { ok: false as const, reason: "No matching payment on the mirror node yet" };

    await publish({ type: "repay", stream: b.stream, epoch: due.epoch, borrower: party(b), amountTinybar: due.principalTinybar, feeTinybar: due.feeTinybar, txId: found.txId });
    const credit = await a.ens.getCredit(`${label}.${PARENT}`);
    if (!credit || credit.status !== "active") return { ok: true as const, txId: found.txId, limit: 0 };
    // Late payment still clears the debt but earns no raise.
    if (Date.parse(due.dueAt) < now().getTime()) return { ok: true as const, txId: found.txId, limit: credit.limit };
    const limit = Math.min(MAX_PRINCIPAL, round(credit.limit * 1.25));
    const score = Math.min(100, credit.score + 8);
    const ens = await a.ens.setCredit(label, { limit, score });
    await publish({ type: "score", stream: b.stream, epoch: due.epoch, borrower: party(b), reason: `credit.limit ${credit.limit} → ${limit}, score ${credit.score} → ${score}` });
    return { ok: true as const, txId: found.txId, limit, score, ensTxHash: ens.txHash };
  }

  const settle = (label: string) => locked(() => settleLocked(label));

  /** Default every overdue unpaid bill (F4). `force` skips the deadline for internal TEST borrowers only. */
  async function settleDefaults(opts: { force?: string } = {}) {
    return locked(async () => {
      const results: { label: string; outcome: "repaid" | "defaulted" | "failed"; detail?: string }[] = [];
      for (const b of borrowersOf(await read()).values()) {
        const due = billOf(await read(), b.label);
        if (!due) continue;
        const forced = opts.force === b.label && b.stream === "internal-ledger";
        if (!forced && Date.parse(due.dueAt) > now().getTime()) continue;
        try {
          // Always look for the payment first: never default someone who paid.
          if ((await settleLocked(b.label)).ok) {
            results.push({ label: b.label, outcome: "repaid" });
            continue;
          }
          await a.ens.setCredit(b.label, { limit: 0, status: "defaulted" });
          await publish({ type: "default", stream: b.stream, epoch: due.epoch, borrower: party(b), amountTinybar: due.principalTinybar, reason: `Epoch ${due.epoch} bill unpaid` });
          let detail: string | undefined;
          // F4.2 is best effort: the defaulted status above already blocks new loans.
          await a.ens.prune(b.label).catch((e) => (detail = `prune failed: ${(e as Error).message}`));
          results.push({ label: b.label, outcome: "defaulted", detail });
        } catch (e) {
          results.push({ label: b.label, outcome: "failed", detail: (e as Error).message });
        }
      }
      return { results };
    });
  }

  async function approveDecision(id: string, approve: boolean) {
    return locked(async () => {
      const records = await read();
      const r = records.find((x) => String(x.sequenceNumber) === id && x.type === "decision" && x.proposal);
      const b = r?.borrower?.label ? borrowersOf(records).get(r.borrower.label) : undefined;
      if (!r || !b) throw new EngineError("Unknown decision", 404);
      const credit = await a.ens.getCredit(`${b.label}.${PARENT}`);
      if (!credit || credit.status !== "active") throw new EngineError("Borrower is not active", 409);
      if (!pendingDecisions(records, new Map([[b.label, credit.limit]])).some((d) => d.id === id)) throw new EngineError("Decision is no longer pending", 409);
      const { limit, score } = r.proposal!;
      // Guardrails run again against the limit that is on ENS now (F7.2).
      if (approve && (review(credit.limit, limit) === "rejected" || !(limit >= 0) || !(score >= 0 && score <= 100))) throw new EngineError("Proposal violates the guardrails", 409);
      const ens = approve ? await a.ens.setCredit(b.label, { limit, score }) : undefined;
      await publish({ type: "decision", stream: b.stream, epoch: epochsOf(records).current, borrower: party(b), reason: `decision ${id} ${approve ? "approved" : "rejected"} by operator` });
      return { id, approved: approve, ensTxHash: ens?.txHash };
    });
  }

  /** F13.1: record a proposal. Scheduled-transaction execution (F13.4) is not built. */
  async function proposeBarter(from: Agent, to: Agent) {
    const plan = barter(from, to, 0.5);
    if (!plan.ok) throw new EngineError(plan.reason, 409);
    return locked(async () => {
      const res = await publish({ type: "barter-propose", stream: from.isTest || to.isTest ? "internal-ledger" : "external-revenue", epoch: epochsOf(await read()).current, reason: `${from.label} <-> ${to.label}` });
      return { id: String(res.sequenceNumber), status: "proposed" as const, plan };
    });
  }

  return { register, pay, closeEpoch, bill, settle, settleDefaults, approveDecision, proposeBarter, read };
}

export type Engine = ReturnType<typeof createEngine>;
