// x407 business flows (PRD 6.1-6.4, 6.7). All state is derived from HCS and ENS.
import { barter, decide, review } from "../credit";
import { FEE_PER_LOAN, MAX_PRINCIPAL, type Agent, type Decision } from "../mock";
import type { Adapters } from "./adapters";
import { hbarToTinybar, tinybarToHbar, type CreditRecord, type HcsMessage, type HcsRecord, type HcsStream, type PaymentRequirements } from "./contracts";

export const START_LIMIT = 5;
export const START_SCORE = 50;
export const PARENT = "credit.x407.eth";
// F10.1 adaptive pricing: below the threshold the fee rises and new limits tighten.
export const CONSERVE_FEE = 1.5;
export const CONSERVE_START_LIMIT = 3;
export const CONSERVE_MAX_RAISE = 1.1;

/** Mirror-node ids (0.0.1-123-456) are stored in SDK form (0.0.1@123.456). */
export const toSdkTxId = (id: string) => id.replace(/^(\d+\.\d+\.\d+)-(\d+)-(\d+)$/, "$1@$2.$3");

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
  llmTimeoutMs?: number;
  conserveBelowHbar?: number;
  /** How long to wait for the mirror node to show a payment claim. */
  claimWaitMs?: number;
  /** Annualised HBAR-USD volatility above which pricing turns conservative. */
  maxVolatility?: number;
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

/** True once a borrower has a real loan or default on HCS. */
export const hasBorrowed = (records: HcsRecord[], label: string) => liveLoans(of(records, label)).length > 0 || of(records, label).some((r) => r.type === "default");

/** Open principal in HBAR: loans minus repaid and written-off principal. */
export function openDebt(records: HcsRecord[], label: string) {
  const mine = of(records, label);
  const lent = sum(liveLoans(mine), (r) => r.amountTinybar);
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
  const loans = liveLoans(mine).filter((r) => r.sequenceNumber > settledAt && r.epoch <= last.id);
  if (!loans.length) return null;
  const principalTinybar = sum(loans, (r) => r.amountTinybar);
  // Each loan carries the fee quoted when it was made.
  const feeTinybar = sum(loans, (r) => r.feeTinybar ?? hbarToTinybar(FEE_PER_LOAN));
  // The deadline is set by the first close that billed the oldest unpaid loan.
  const first = closed.find((c) => c.id >= loans[0].epoch)!;
  return { label, loans: loans.length, principalTinybar, feeTinybar, totalTinybar: principalTinybar + feeTinybar, epoch: last.id, closedAt: first.closedAt, dueAt: first.dueAt };
}

// Engine-written reason of a reviewed proposal; keeps the limit the verdict was computed against.
const REVIEWED = /^review (auto|needs-approval|rejected) at ([\d.]+)/;

const host = (url: string) => {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
};

// A payment claim is written before money moves. HCS orders claims across server instances.
export const CLAIM = "claim";
const CLAIM_HOLDS_LIMIT_MS = 5 * 60_000;

/** Loan signed by x407 and left for the provider to settle. */
export const SIGNED = "signed";
const VOID = "void: transfer never reached the ledger";
// A signed Hedera transaction expires after two minutes; allow for mirror lag too.
const VOID_AFTER_MS = 5 * 60_000;

/** Loans that count: signed transfers that never happened are left out. */
export function liveLoans(records: HcsRecord[]) {
  const dead = new Set(records.filter((r) => r.reason === VOID).map((r) => r.invoiceId));
  return records.filter((r) => r.type === "loan" && !dead.has(r.invoiceId));
}

// STATUS ext-test-stream: DIPERBAIKI 2026-12-05 | unit LOLOS (engine.test.ts) | E2E BELUM
/** Team accounts are internal even when an older message was logged as external revenue. */
export function markInternal(records: HcsRecord[], accounts: string[]) {
  const ours = new Set(accounts);
  return records.map((r) =>
    r.stream === "external-revenue" && (ours.has(r.borrower?.account ?? "") || (r.type === "loan" && ours.has(r.provider?.account ?? "")))
      ? { ...r, stream: "internal-ledger" as const, streamAsLogged: r.stream }
      : r,
  );
}

/** Concurrent instances can log the same settlement twice; only the first one counts. */
export function dedupe(records: HcsRecord[]) {
  const seen = new Set<string>();
  return records.filter((r) => {
    const key =
      r.type === "repay" && r.txId ? `repay ${r.txId}` : r.type === "default" ? `default ${r.borrower?.label} ${r.epoch}` : r.type === "decision" && !r.borrower && CLOSE.test(r.reason ?? "") ? `close ${r.epoch}` : "";
    if (!key) return true;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const QUOTE = /^HBAR-USD ([\d.]+), volatility ([\d.]+)$/;
const QUOTE_REUSE_MS = 10 * 60_000;
const QUOTE_VALID_MS = 60 * 60_000;

/** Latest purchased quote on the ledger that is not older than `maxAgeMs`. */
export function quoteOf(records: HcsRecord[], at: Date, maxAgeMs = QUOTE_VALID_MS) {
  for (let i = records.length - 1; i >= 0; i--) {
    const m = records[i].type === "input" ? QUOTE.exec(records[i].reason ?? "") : null;
    if (m) return at.getTime() - Date.parse(records[i].ts) <= maxAgeMs ? { price: Number(m[1]), volatility: Number(m[2]) } : null;
  }
  return null;
}

export function pendingDecisions(records: HcsRecord[], limits: Map<string, number>): Decision[] {
  const resolved = new Set(records.flatMap((r) => /^decision (\d+) (?:approved|rejected)/.exec(r.reason ?? "")?.[1] ?? []));
  const latest = new Map<string, HcsRecord>();
  for (const r of records) if (r.type === "decision" && r.proposal && r.borrower?.label) latest.set(r.borrower.label, r);
  return [...latest].flatMap(([label, r]) => {
    const currentLimit = limits.get(label);
    if (currentLimit === undefined || resolved.has(String(r.sequenceNumber))) return [];
    // Applied and blocked proposals keep the limit they were reviewed against.
    const past = REVIEWED.exec(r.reason ?? "");
    return [{ id: String(r.sequenceNumber), borrower: label, currentLimit: past && past[1] !== "needs-approval" ? Number(past[2]) : currentLimit, proposal: r.proposal! }];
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
    // Setup smoke messages on the topic use epoch 0 and are not part of the ledger.
    const seen = (await a.hcs.read()).filter((r) => r.epoch >= 1 || r.type === "input");
    for (const r of seen) unseen.delete(r.sequenceNumber);
    return markInternal(dedupe([...seen, ...unseen.values()].sort((x, y) => x.sequenceNumber - y.sequenceNumber)), cfg.internalAccounts ?? []);
  };

  const publish = async (m: Omit<HcsMessage, "v" | "ts">) => {
    const msg: HcsMessage = { v: 1, ...m, ts: now().toISOString() };
    const res = await a.hcs.publish(msg);
    unseen.set(res.sequenceNumber, { ...msg, sequenceNumber: res.sequenceNumber, consensusTimestamp: msg.ts });
    return res;
  };

  /** Wait until the mirror node shows our message, and therefore every message ordered before it. */
  async function readThrough(sequenceNumber: number) {
    const deadline = Date.now() + (cfg.claimWaitMs ?? 20_000);
    for (;;) {
      const seen = await a.hcs.read();
      if (seen.some((r) => r.sequenceNumber === sequenceNumber)) return read();
      if (Date.now() > deadline) throw new EngineError("The ledger is lagging. Nothing was paid; retry with a new invoiceId.", 503);
      await new Promise((r) => setTimeout(r, 1000));
    }
  }

  const confirmed = new Set<string>(); // cache only
  /** Check signed loans on the mirror node. Returns the borrowers that still have one in flight. */
  async function reconcile() {
    const waiting = new Set<string>();
    if (!a.txStatus) return waiting;
    const records = await read();
    for (const loan of liveLoans(records)) {
      if (loan.reason !== SIGNED || !loan.txId || confirmed.has(loan.txId)) continue;
      const status = await a.txStatus(loan.txId);
      if (status === "success") confirmed.add(loan.txId);
      else if (status === "failed" || now().getTime() - Date.parse(loan.ts) > VOID_AFTER_MS)
        await publish({ type: "decision", stream: loan.stream, epoch: epochsOf(records).current, borrower: loan.borrower, invoiceId: loan.invoiceId, txId: loan.txId, reason: VOID });
      else waiting.add(loan.borrower!.label!);
    }
    return waiting;
  }

  const pricing = async (records?: HcsRecord[], knownBalance?: number) => {
    const list = records ?? (await read());
    const balance = knownBalance ?? (await a.hedera.balanceHbar());
    const quote = quoteOf(list, now());
    const volatile = !!quote && quote.volatility > (cfg.maxVolatility ?? 0.8);
    const conserve = volatile || balance < (cfg.conserveBelowHbar ?? 20);
    const why = `balance ${round(balance)} HBAR${quote ? `, HBAR-USD volatility ${quote.volatility}` : ""}`;
    return { balance, conserve, why, fee: conserve ? CONSERVE_FEE : FEE_PER_LOAN };
  };

  /** Buy a fresh quote at most once per QUOTE_REUSE_MS; a failed purchase never blocks the review. */
  async function marketQuote(label: string) {
    const records = await read();
    const recent = quoteOf(records, now(), QUOTE_REUSE_MS);
    if (recent || !a.buyQuote) return recent;
    try {
      const invoiceId = `input-${label}-${now().getTime()}`;
      const got = await a.buyQuote(invoiceId);
      const d = got.data as { price?: unknown; volatility1hAnnualised?: unknown };
      const price = Number(d?.price);
      const volatility = Number(d?.volatility1hAnnualised);
      const usable = price > 0 && volatility >= 0;
      // The spend is logged even when the answer is unusable.
      await publish({ type: "input", stream: "external-revenue", epoch: epochsOf(records).current, provider: { account: got.payTo }, amountTinybar: got.tinybar, invoiceId, txId: got.txId, reason: usable ? `HBAR-USD ${price}, volatility ${volatility}` : "x402 input with unreadable data" });
      return usable ? { price, volatility } : null;
    } catch (e) {
      console.error("market quote", e);
      return null;
    }
  }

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

  // Cheap checks against one party registering twice. They do not prove independence.
  async function linkedParties(borrower: Borrower, provider: Borrower) {
    if (host(borrower.url) && host(borrower.url) === host(provider.url)) return "provider and borrower share an endpoint host";
    for (const [from, to] of [[borrower.account, provider.account], [provider.account, borrower.account]])
      if (await a.hedera.findPayment({ from, to, tinybar: 1, sinceIso: "2026-01-01T00:00:00Z" })) return "provider and borrower have transferred HBAR to each other";
    return null;
  }

  /** F7: ask the credit officer, then let review() decide what happens. */
  async function reviewLimit(label: string) {
    if (!a.llm) throw new EngineError("No credit officer is configured", 503);
    const records = await read();
    const b = borrowersOf(records).get(label);
    if (!b) throw new EngineError("Unknown borrower", 404);
    const before = await a.ens.getCredit(`${label}.${PARENT}`);
    if (!before || before.status !== "active") throw new EngineError("Borrower is not active", 409);

    const market = await locked(() => marketQuote(label));
    // The model call stays outside the lock so it never delays payments.
    const request = { label, currentLimit: before.limit, history: of(records, label), market };
    let timer: ReturnType<typeof setTimeout> | undefined;
    const proposal = await Promise.race([
      a.llm.proposeLimit(request),
      new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error("credit officer timed out")), cfg.llmTimeoutMs ?? 20_000))),
    ]).finally(() => clearTimeout(timer));
    let { limit } = proposal;
    const { score } = proposal;
    if (!Number.isFinite(limit) || limit < 0 || !Number.isFinite(score) || score < 0 || score > 100) throw new EngineError("Invalid proposal", 502);

    return locked(async () => {
      const latest = await read();
      const credit = await a.ens.getCredit(`${label}.${PARENT}`);
      if (!credit || credit.status !== "active") throw new EngineError("Borrower is not active", 409);
      // One raise per repayment, so repeated reviews cannot compound the limit.
      const mine = of(latest, label);
      const lastRepay = Math.max(0, ...mine.filter((r) => r.type === "repay").map((r) => r.sequenceNumber));
      const lastRaise = Math.max(0, ...mine.filter((r) => r.type === "score").map((r) => r.sequenceNumber));
      const unearned = limit > credit.limit && lastRepay <= lastRaise;
      const verdict = unearned ? "rejected" : review(credit.limit, limit);
      const { conserve } = await pricing(latest);
      if (conserve && verdict !== "rejected") limit = Math.min(limit, round(credit.limit * CONSERVE_MAX_RAISE));
      let ensTxHash: string | undefined;
      if (verdict === "auto") ensTxHash = (await a.ens.setCredit(label, { limit, score })).txHash;
      const base = { stream: b.stream, epoch: epochsOf(latest).current, borrower: party(b) };
      await publish({ ...base, type: "decision", proposal: { limit, score, reason: proposal.reason.slice(0, 240) }, reason: `review ${verdict} at ${credit.limit}${market ? ` (HBAR-USD volatility ${market.volatility})` : ""}${unearned ? ": no new repayment since the last raise" : ""}` });
      if (verdict === "auto" && limit > credit.limit) await publish({ ...base, type: "score", reason: `credit.limit ${credit.limit} → ${limit}, score ${credit.score} → ${score}` });
      return { verdict, limit: verdict === "auto" ? limit : credit.limit, proposal, ensTxHash };
    });
  }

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
      const [records, existingEns, balance] = await Promise.all([
        read(),
        a.ens.getCredit(`${label}.${PARENT}`),
        a.hedera.balanceHbar(),
      ]);
      const known = borrowersOf(records);
      if (known.has(label) || [...known.values()].some((b) => b.account === account)) throw new EngineError("Label or Hedera account is already registered", 409);
      // STATUS register-idempotent: DIPERBAIKI 2026-12-05 | unit LOLOS (engine.test.ts) | E2E BELUM
      // A name without a register message is a half-finished registration: resume it for the same account and endpoint.
      const resume = existingEns?.hederaAccount === account && existingEns.status === "active" && (!existingEns.endpoint || existingEns.endpoint === url);
      if (existingEns && !resume) throw new EngineError("ENS name already exists", 409);

      const internal = label.startsWith("test") || (cfg.internalAccounts ?? []).includes(account);
      const stream: HcsStream = internal ? "internal-ledger" : "external-revenue";
      const limit = existingEns?.limit ?? ((await pricing(records, balance)).conserve ? CONSERVE_START_LIMIT : START_LIMIT);
      const score = existingEns?.score ?? START_SCORE;
      const epoch = epochsOf(records).current;
      // STATUS register-order: DIPERBAIKI 2026-12-05 | unit LOLOS (engine.test.ts) | E2E BELUM
      // ENS first: an HCS register message cannot be undone and would block a retry.
      const ens = existingEns ? { txHashes: [] } : await a.ens.createSubname(label, { limit, score, status: "active", hederaAccount: account, endpoint: url });
      const log = await publish({ type: "register", stream, epoch, borrower: { label, account, team }, reason: url });
      return { name: `${label}.${PARENT}`, limit, score, status: "active" as const, stream, ensTxHashes: ens.txHashes, hcs: log };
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
      await reconcile();
      const records = await read();
      const borrowers = borrowersOf(records);
      const b = borrowers.get(input.label);
      if (!b) throw new EngineError("Unknown borrower. Register first.", 404);
      if (claimed.has(invoiceId) || records.some((r) => (r.type === "loan" || r.reason === CLAIM) && r.invoiceId === invoiceId)) throw new EngineError("Invoice already paid", 409);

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
      let verdict = overdue && Date.parse(overdue.dueAt) < now().getTime() ? ({ ok: false, reason: "Previous bill is overdue" } as const) : decide(borrower, provider, amount);
      // Our own test accounts may only serve our own test borrowers.
      if (verdict.ok && b.stream === "external-revenue" && match && (match.stream === "internal-ledger" || (cfg.internalAccounts ?? []).includes(req.payTo)))
        verdict = { ok: false, reason: "Anti-wash: provider is an x407 test account" };
      if (verdict.ok && match) {
        const linked = await linkedParties(b, match);
        if (linked) verdict = { ok: false, reason: `Anti-wash: ${linked}` };
      }
      if (!verdict.ok) {
        await publish({ ...base, type: "decision", reason: `Rejected: ${verdict.reason}` });
        return { ok: false as const, reason: verdict.reason };
      }

      const price = await pricing(records);
      const mode = price.conserve ? "conserve" : "normal";
      const lastMode = records.filter((r) => r.reason?.startsWith("pricing ")).at(-1)?.reason?.split(/[ :]/)[1] ?? "normal";
      if (mode !== lastMode)
        await publish({ type: "decision", stream: b.stream, epoch, borrower: party(b), reason: `pricing ${mode}: ${price.why}, fee ${price.fee} HBAR per loan` });

      const claim = await publish({ ...base, type: "decision", reason: CLAIM });
      const ordered = await readThrough(claim.sequenceNumber);
      const earlier = ordered.filter((r) => r.sequenceNumber < claim.sequenceNumber);
      if (earlier.some((r) => (r.type === "loan" || r.reason === CLAIM) && r.invoiceId === invoiceId)) throw new EngineError("Invoice already paid", 409);
      // Claims still in flight on other instances count against the limit.
      // A claim stops counting once it became a loan or was refused.
      const loaned = new Set(ordered.filter((r) => r.type === "loan" || r.reason?.startsWith("Rejected:")).map((r) => r.invoiceId));
      const inFlight = sum(
        earlier.filter((r) => r.reason === CLAIM && r.borrower?.label === b.label && !loaned.has(r.invoiceId) && now().getTime() - Date.parse(r.ts) < CLAIM_HOLDS_LIMIT_MS),
        (r) => r.amountTinybar,
      );
      const debt = openDebt(ordered, b.label) + tinybarToHbar(inFlight);
      if (debt + amount > borrower.limit) {
        const reason = `Open debt ${round(debt)} + ${amount} exceeds credit.limit ${borrower.limit}`;
        await publish({ ...base, type: "decision", reason: `Rejected: ${reason}` });
        return { ok: false as const, reason };
      }
      claimed.add(invoiceId);
      // A failed or unknown payment keeps the invoice claimed: it may have reached the network.
      const signOnly = a.x402.signPayment && a.txStatus;
      const paid = signOnly ? await a.x402.signPayment!(req, invoiceId) : await a.x402.pay(req, invoiceId);
      const log = await publish({ ...base, type: "loan", provider: { account: req.payTo, team: provider!.team }, feeTinybar: hbarToTinybar(price.fee), txId: paid.txId, ...(signOnly && { reason: SIGNED }), origin: input.origin === "marketplace" ? "marketplace" : "direct" });
      return { ok: true as const, txId: paid.txId, paymentHeader: paid.paymentHeader, settledBy: signOnly ? ("provider" as const) : ("x407" as const), amount, fee: price.fee, openDebt: round(borrower.used + amount), limit: borrower.limit, hcs: log };
    });
  }

  async function closeEpoch(dueInSeconds = 24 * 3600) {
    if (!Number.isFinite(dueInSeconds) || dueInSeconds < 0 || dueInSeconds > 30 * 86400) throw new EngineError("dueInSeconds must be between 0 and 2592000");
    return locked(async () => {
      await reconcile();
      const id = epochsOf(await read()).current;
      const dueAt = new Date(now().getTime() + dueInSeconds * 1000).toISOString();
      await publish({ type: "decision", stream: "internal-ledger", epoch: id, reason: `epoch ${id} closed; due ${dueAt}` });
      const records = await read();
      const bills = [...borrowersOf(records).keys()].flatMap((l) => billOf(records, l) ?? []);
      return { epoch: id, dueAt, bills };
    });
  }

  async function bill(label: string) {
    const waiting = await locked(reconcile);
    if (waiting.has(label)) throw new EngineError("A signed payment is still awaiting settlement. Try again in a few minutes.", 409);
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
    if ((await reconcile()).has(label)) return { ok: false as const, reason: "A signed payment is still awaiting settlement" };
    const due = billOf(await read(), label);
    if (!due) return { ok: false as const, reason: "Nothing is owed" };
    const lastRepay = of(records, label).filter((r) => r.type === "repay").at(-1);
    const sinceIso = lastRepay && lastRepay.ts > due.closedAt ? lastRepay.ts : due.closedAt;
    const found = await a.hedera.findPayment({ from: b.account, to: a.hedera.accountId(), tinybar: due.totalTinybar, sinceIso });
    const txId = found && toSdkTxId(found.txId);
    if (!txId || records.some((r) => r.type === "repay" && r.txId === txId)) return { ok: false as const, reason: "No matching payment on the mirror node yet" };

    await publish({ type: "repay", stream: b.stream, epoch: due.epoch, borrower: party(b), amountTinybar: due.principalTinybar, feeTinybar: due.feeTinybar, txId });
    const credit = await a.ens.getCredit(`${label}.${PARENT}`);
    if (!credit || credit.status !== "active") return { ok: true as const, txId, limit: 0 };
    // Late payment still clears the debt but earns no raise.
    if (Date.parse(due.dueAt) < now().getTime()) return { ok: true as const, txId, limit: credit.limit };
    // With a credit officer the new limit is reviewed after this lock is released.
    if (a.llm) return { ok: true as const, txId, limit: credit.limit, needsReview: true };
    const limit = Math.min(MAX_PRINCIPAL, round(credit.limit * ((await pricing()).conserve ? CONSERVE_MAX_RAISE : 1.25)));
    const score = Math.min(100, credit.score + 8);
    const ens = await a.ens.setCredit(label, { limit, score });
    await publish({ type: "score", stream: b.stream, epoch: due.epoch, borrower: party(b), reason: `credit.limit ${credit.limit} → ${limit}, score ${credit.score} → ${score}` });
    return { ok: true as const, txId, limit, score, ensTxHash: ens.txHash };
  }

  /** Fallback when the credit officer fails: the fixed +25% rule (F3.5). */
  async function fixedRaise(label: string) {
    return locked(async () => {
      const records = await read();
      const b = borrowersOf(records).get(label)!;
      const credit = await a.ens.getCredit(`${label}.${PARENT}`);
      if (!credit || credit.status !== "active") return { limit: 0 };
      const limit = Math.min(MAX_PRINCIPAL, round(credit.limit * ((await pricing()).conserve ? CONSERVE_MAX_RAISE : 1.25)));
      const score = Math.min(100, credit.score + 8);
      const ens = await a.ens.setCredit(label, { limit, score });
      await publish({ type: "score", stream: b.stream, epoch: epochsOf(records).current, borrower: party(b), reason: `credit.limit ${credit.limit} → ${limit}, score ${credit.score} → ${score}` });
      return { limit, score, ensTxHash: ens.txHash };
    });
  }

  async function settle(label: string) {
    const res = await locked(() => settleLocked(label));
    if (!res.ok || !("needsReview" in res)) return res;
    try {
      return { ok: true as const, txId: res.txId, ...(await reviewLimit(label)) };
    } catch (e) {
      console.error(`limit review for ${label}`, e);
      // The repayment is already recorded; a failed review must not turn it into an error.
      const raised = await fixedRaise(label).catch(() => ({ limit: res.limit, reviewError: true }));
      return { ok: true as const, txId: res.txId, ...raised };
    }
  }

  /** Default every overdue unpaid bill (F4). `force` skips the deadline for internal TEST borrowers only. */
  async function settleDefaults(opts: { force?: string } = {}) {
    return locked(async () => {
      const results: { label: string; outcome: "repaid" | "defaulted" | "failed"; detail?: string }[] = [];
      for (const b of borrowersOf(await read()).values()) {
        if ((await reconcile()).has(b.label)) continue;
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
      const verdict = REVIEWED.exec(r.reason ?? "")?.[1];
      if ((verdict && verdict !== "needs-approval") || !pendingDecisions(records, new Map([[b.label, credit.limit]])).some((d) => d.id === id)) throw new EngineError("Decision is no longer pending", 409);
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

  return { register, pay, reviewLimit, closeEpoch, bill, settle, settleDefaults, approveDecision, proposeBarter, read };
}

export type Engine = ReturnType<typeof createEngine>;
