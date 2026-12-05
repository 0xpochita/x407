import assert from "node:assert/strict";
import { hbarToTinybar } from "./contracts";
import type { HcsRecord } from "./contracts";
import { createEngine, hasBorrowed, dedupe, markInternal, openDebt, pendingDecisions, toSdkTxId } from "./engine";
import { createStubs, STUB_SELF_ACCOUNT } from "./stubs";
import { billedEpoch } from "./types";

let clock = Date.parse("2026-12-05T10:00:00Z");
const s = createStubs([]);
const e = createEngine(s, { now: () => new Date(clock) });
const req = (payTo: string, hbar: number) => ({ scheme: "exact", network: "hedera-testnet", payTo, maxAmountRequired: String(hbarToTinybar(hbar)) });
const status = (code: number) => (err: unknown) => (err as { status: number }).status === code;
const buy = async (label: string, payTo: string, hbar: number, invoiceId: string) => e.pay({ label, invoiceId, requirements: req(payTo, hbar) });

await e.register({ label: "alpha", team: "A", account: "0.0.100", url: "https://a.example" });
await e.register({ label: "beta", team: "B", account: "0.0.200", url: "https://b.example" });
await e.register({ label: "alpha2", team: "A", account: "0.0.101", url: "https://a2.example" });
await e.register({ label: "test", team: "T", account: "0.0.300", url: "https://t.example" });
await assert.rejects(e.register({ label: "gamma", team: "G", account: STUB_SELF_ACCOUNT, url: "https://g.example" }), status(409));
await assert.rejects(e.register({ label: "dup", team: "D", account: "0.0.100", url: "https://d.example" }), status(409));
await assert.rejects(e.register({ label: "Bad Name", account: "0.0.9", url: "https://d.example" }), status(400));

// a failed ENS write leaves no register message, so the retry succeeds
const f = createStubs([]);
let ensDown = true;
const g = createEngine({ ...f, ens: { ...f.ens, createSubname: async (...args: Parameters<typeof f.ens.createSubname>) => (ensDown ? Promise.reject(new Error("ens reverted")) : f.ens.createSubname(...args)) } });
const retry = { label: "retry", account: "0.0.500", url: "https://retry.example" };
await assert.rejects(g.register(retry), /ens reverted/);
assert.equal((await g.read()).filter((r) => r.type === "register").length, 0);
ensDown = false;
assert.equal((await g.register(retry)).status, "active");
assert.equal((await g.read()).filter((r) => r.type === "register").length, 1);

// ENS written but HCS publish failed: the retry only publishes
const h = createStubs([]);
let hcsDown = true;
let created = 0;
const k = createEngine({
  ...h,
  ens: { ...h.ens, createSubname: async (...args: Parameters<typeof h.ens.createSubname>) => (created++, h.ens.createSubname(...args)) },
  hcs: { ...h.hcs, publish: async (...args: Parameters<typeof h.hcs.publish>) => (hcsDown ? Promise.reject(new Error("hcs down")) : h.hcs.publish(...args)) },
});
const half = { label: "half", account: "0.0.600", url: "https://half.example" };
await assert.rejects(k.register(half), /hcs down/);
hcsDown = false;
await assert.rejects(k.register({ ...half, account: "0.0.601" }), status(409));
await assert.rejects(k.register({ ...half, url: "https://other.example" }), status(409));
const resumed = await k.register(half);
assert.deepEqual([resumed.status, resumed.ensTxHashes, created], ["active", [], 1]);
assert.equal((await k.read()).filter((r) => r.type === "register").length, 1);
await assert.rejects(k.register(half), status(409));

// loan, replay, limit, anti-wash
assert.equal((await buy("alpha", "0.0.200", 2, "i1")).ok, true);
await assert.rejects(buy("alpha", "0.0.200", 2, "i1"), status(409));
for (const [payTo, hbar] of [["0.0.200", 4], ["0.0.100", 1], ["0.0.101", 1], [STUB_SELF_ACCOUNT, 1], ["0.0.999", 1]] as const)
  assert.equal((await buy("alpha", payTo, hbar, `r-${payTo}-${hbar}`)).ok, false);
await assert.rejects(e.pay({ label: "alpha", invoiceId: "neg", requirements: { ...req("0.0.200", 1), maxAmountRequired: "-5" } }), status(400));

// ENS is read at request time (F2.2)
await s.ens.setCredit("alpha", { limit: 2 });
assert.equal((await buy("alpha", "0.0.200", 1, "i2")).ok, false);
await s.ens.setCredit("alpha", { limit: 5 });

// concurrent requests cannot both pass the same limit
const both = await Promise.all([buy("alpha", "0.0.200", 2, "c1"), buy("alpha", "0.0.200", 2, "c2")]);
assert.deepEqual(both.map((r) => r.ok), [true, false]);
assert.equal(openDebt(await e.read(), "alpha"), 4);

// no bill before the epoch closes
assert.equal(await e.bill("alpha"), null);
assert.equal((await buy("test", "0.0.200", 3, "t1")).ok, true);
const closed = await e.closeEpoch(3600);
assert.equal(closed.bills.length, 2);
const due = (await e.bill("alpha"))!;
assert.equal(due.totalTinybar, hbarToTinybar(6));

// repayment only counts once the mirror node shows it
clock += 1000;
assert.equal((await e.settle("alpha")).ok, false);
s.payments.push({ from: "0.0.100", to: STUB_SELF_ACCOUNT, tinybar: due.totalTinybar, ts: new Date(clock).toISOString(), txId: "pay-1" });
const repaid = await e.settle("alpha");
assert.equal(repaid.ok, true);
assert.equal((await s.ens.getCredit("alpha"))!.limit, 6.25);
assert.equal(openDebt(await e.read(), "alpha"), 0);
assert.equal((await e.settle("alpha")).ok, false);

// forced default works for internal borrowers only, then prunes
assert.deepEqual((await e.settleDefaults()).results, []);
assert.deepEqual((await e.settleDefaults({ force: "test" })).results.map((r) => r.outcome), ["defaulted"]);
assert.equal(await s.ens.getCredit("test"), null);
const log = await e.read();
const loss = log.find((r) => r.type === "default")!;
assert.equal(loss.stream, "internal-ledger");
assert.equal(loss.amountTinybar, hbarToTinybar(3));
assert.equal((await buy("test", "0.0.200", 1, "t2")).ok, false);
assert.ok(log.filter((r) => r.borrower?.label === "test").every((r) => r.stream === "internal-ledger"));

// operator approval, once
const { sequenceNumber } = await s.hcs.publish({ v: 1, type: "decision", stream: "external-revenue", epoch: 2, borrower: { label: "beta", account: "0.0.200" }, proposal: { limit: 7, score: 60, reason: "x" }, ts: new Date(clock).toISOString() });
assert.equal(pendingDecisions(await e.read(), new Map([["beta", 5]])).length, 1);
await e.approveDecision(String(sequenceNumber), true);
assert.equal((await s.ens.getCredit("beta"))!.limit, 7);
await assert.rejects(e.approveDecision(String(sequenceNumber), true), status(409));

// a proposal above 10 HBAR stays pending until the operator approves it
const big = createStubs([]);
const m = createEngine(big);
await m.register({ label: "whale", account: "0.0.700", url: "https://whale.example" });
await big.ens.setCredit("whale", { limit: 8 });
const asked = await big.hcs.publish({ v: 1, type: "decision", stream: "external-revenue", epoch: 1, borrower: { label: "whale", account: "0.0.700" }, proposal: { limit: 11, score: 70, reason: "x" }, ts: new Date(clock).toISOString() });
assert.equal(pendingDecisions(await m.read(), new Map([["whale", 8]])).length, 1);
assert.equal((await big.ens.getCredit("whale"))!.limit, 8);
await m.approveDecision(String(asked.sequenceNumber), true);
assert.equal((await big.ens.getCredit("whale"))!.limit, 11);

// a pruned name stays listed only if it borrowed or defaulted
const rec = (type: HcsRecord["type"], label: string) => ({ v: 1, type, stream: "internal-ledger", epoch: 1, borrower: { label, account: "0.0.1" }, ts: "", sequenceNumber: 1 }) as HcsRecord;
assert.equal(hasBorrowed([rec("register", "perf-a")], "perf-a"), false);
assert.equal(hasBorrowed([rec("register", "x"), rec("default", "x")], "x"), true);

// billing is labelled with the closed epoch, not the open one
assert.equal(billedEpoch({ mode: "live", epoch: { id: 3, openedAt: "", dueAt: "2026-12-05T20:12:35Z" } }), 2);
assert.equal(billedEpoch({ mode: "live", epoch: { id: 1, openedAt: "", dueAt: "" } }), 1);

// credit officer: review() decides, one raise per repayment
const t = createStubs([]);
let next = { limit: 6, score: 70, reason: 'source: "rule"; review: auto; x' };
let down = false;
const o = createEngine({ ...t, llm: { proposeLimit: async () => (down ? Promise.reject(new Error("down")) : next) } }, { now: () => new Date(clock) });
await o.register({ label: "ann", account: "0.0.1", url: "https://ann.example" });
await o.register({ label: "bob", account: "0.0.2", url: "https://bob.example" });
await o.register({ label: "sock", account: "0.0.3", url: "https://www.ann.example/x" });
await o.register({ label: "kin", account: "0.0.4", url: "https://kin.example" });
t.payments.push({ from: "0.0.4", to: "0.0.1", tinybar: 5, ts: "2026-12-05T00:00:00Z", txId: "k" });
const ann = (payTo: string, id: string) => o.pay({ label: "ann", invoiceId: id, requirements: req(payTo, 1) });
for (const [payTo, why] of [["0.0.3", /endpoint host/], ["0.0.4", /transferred HBAR/]] as const) {
  const r = await ann(payTo, `w${payTo}`);
  assert.ok(!r.ok && why.test(r.reason));
}
const cycle = async (n: number) => {
  clock += 1000;
  assert.equal((await ann("0.0.2", `p${n}`)).ok, true);
  await o.closeEpoch(3600);
  clock += 1000;
  t.payments.push({ from: "0.0.1", to: STUB_SELF_ACCOUNT, tinybar: (await o.bill("ann"))!.totalTinybar, ts: new Date(clock).toISOString(), txId: `repay-${n}` });
  const res = await o.settle("ann");
  assert.equal(res.ok, true);
  return res;
};
const limit = async () => (await t.ens.getCredit("ann"))!.limit;
const pending = async () => pendingDecisions(await o.read(), new Map([["ann", await limit()]]));
await cycle(1);
assert.equal(await limit(), 6);
next = { ...next, limit: 7 };
assert.equal((await o.reviewLimit("ann")).verdict, "rejected");
assert.equal(await limit(), 6);
const blocked = (await pending())[0];
await assert.rejects(o.approveDecision(blocked.id, true), status(409));
next = { ...next, limit: 20 };
await cycle(2);
assert.equal(await limit(), 6);
await t.ens.setCredit("ann", { limit: 8 });
next = { ...next, limit: 11 };
await cycle(3);
assert.equal(await limit(), 8);
await o.approveDecision((await pending())[0].id, true);
assert.equal(await limit(), 11);
down = true;
await cycle(4);
assert.equal(await limit(), 13.75);

// F10.1: low balance raises the fee, tightens new limits and logs the switch once
const p = createStubs([]);
const q = createEngine({ ...p, hedera: { ...p.hedera, balanceHbar: async () => 1.7 } }, { now: () => new Date(clock) });
assert.equal((await q.register({ label: "low", account: "0.0.1", url: "https://low.example" })).limit, 3);
await q.register({ label: "shop", account: "0.0.2", url: "https://shop.example" });
for (const id of ["f1", "f2"]) {
  const r = await q.pay({ label: "low", invoiceId: id, requirements: req("0.0.2", 0.1) });
  assert.ok(r.ok && r.fee === 1.5);
}
assert.equal((await q.read()).filter((r) => r.reason?.startsWith("pricing conserve")).length, 1);
await q.closeEpoch(3600);
assert.equal((await q.bill("low"))!.feeTinybar, hbarToTinybar(3));

assert.equal(toSdkTxId("0.0.5-1700000000-000000001"), "0.0.5@1700000000.000000001");

// serverless: two instances share only the ledger
const u = createStubs([]);
const cfgU = { now: () => new Date(clock), internalAccounts: ["0.0.9"] };
const one = createEngine(u, cfgU);
const two = createEngine(u, cfgU);
await one.register({ label: "ext", account: "0.0.1", url: "https://ext.example" });
await one.register({ label: "shop", account: "0.0.2", url: "https://shop.example" });
await one.register({ label: "demo", account: "0.0.9", url: "https://demo.example" });
await one.register({ label: "testbuyer", account: "0.0.3", url: "https://buyer.example" });
const on = (e: typeof one, label: string, payTo: string, hbar: number, id: string) => e.pay({ label, invoiceId: id, requirements: req(payTo, hbar) });
const split = await Promise.all([on(one, "ext", "0.0.2", 3, "m1"), on(two, "ext", "0.0.2", 3, "m2")]);
assert.equal(split.filter((r) => r.ok).length, 1);
const same = await Promise.allSettled([on(one, "ext", "0.0.2", 1, "m3"), on(two, "ext", "0.0.2", 1, "m3")]);
assert.equal(same.filter((r) => r.status === "fulfilled" && r.value.ok).length, 1);
assert.equal((await one.read()).filter((r) => r.type === "loan" && r.invoiceId === "m3").length, 1);
// our demo provider serves our test borrowers only, on the internal ledger
const own = await on(one, "testbuyer", "0.0.9", 0.1, "d1");
assert.ok(own.ok);
assert.equal((await one.read()).find((r) => r.type === "loan" && r.invoiceId === "d1")!.stream, "internal-ledger");
const outside = await on(one, "ext", "0.0.9", 0.1, "d2");
assert.ok(!outside.ok && /test account/.test(outside.reason));
const twice: HcsRecord = { v: 1, type: "repay", stream: "internal-ledger", epoch: 1, txId: "x", ts: "", sequenceNumber: 1, consensusTimestamp: "" };
assert.equal(dedupe([twice, { ...twice, sequenceNumber: 2 }]).length, 1);

// F8.1 + D4: one quote per window, logged as input; high volatility tightens pricing
const w = createStubs([]);
let bought = 0;
const v = createEngine(
  { ...w, llm: { proposeLimit: async () => ({ limit: 5, score: 50, reason: "r" }) }, buyQuote: async () => ({ payTo: "0.0.77", tinybar: 1_000_000, txId: `q${++bought}`, data: { price: 0.05, volatility1hAnnualised: 1.2 } }) },
  { now: () => new Date(clock) },
);
assert.equal((await v.register({ label: "vol", account: "0.0.1", url: "https://vol.example" })).limit, 5);
await v.register({ label: "mart", account: "0.0.2", url: "https://mart.example" });
await v.reviewLimit("vol");
await v.reviewLimit("vol");
assert.equal(bought, 1);
assert.equal((await v.read()).filter((r) => r.type === "input").length, 1);
const dear = await v.pay({ label: "vol", invoiceId: "v1", requirements: req("0.0.2", 1) });
assert.ok(dear.ok && dear.fee === 1.5);

// F2.5 sign-only: the loan counts while in flight and is voided if it never lands
const x = createStubs([]);
const state = new Map<string, "success" | "failed" | "missing">();
const y = createEngine(
  { ...x, x402: { pay: async () => { throw new Error("must not settle"); }, signPayment: async (_r, id) => ({ txId: `s-${id}`, paymentHeader: "h" }) }, txStatus: async (id) => state.get(id) ?? "missing" },
  { now: () => new Date(clock) },
);
await y.register({ label: "buyer", account: "0.0.1", url: "https://b1.example" });
await y.register({ label: "seller", account: "0.0.2", url: "https://s1.example" });
for (const id of ["landed", "lost"]) {
  const r = await y.pay({ label: "buyer", invoiceId: id, requirements: req("0.0.2", 1) });
  assert.ok(r.ok && r.settledBy === "provider" && r.txId === `s-${id}`);
}
state.set("s-landed", "success");
await y.closeEpoch(3600);
await assert.rejects(y.bill("buyer"), status(409));
assert.equal(openDebt(await y.read(), "buyer"), 2);
clock += 6 * 60_000;
assert.equal((await y.bill("buyer"))!.principalTinybar, hbarToTinybar(1));
assert.equal(openDebt(await y.read(), "buyer"), 1);

// a register logged as external is corrected once its account is listed as ours
const old: HcsRecord = { v: 1, type: "register", stream: "external-revenue", epoch: 2, borrower: { label: "ext-test", account: "0.0.9999001", team: "ExtTest" }, ts: "", sequenceNumber: 24, consensusTimestamp: "" };
assert.equal(markInternal([old], ["0.0.9999001"])[0].stream, "internal-ledger");
assert.equal(markInternal([old], [])[0].stream, "external-revenue");

console.log("engine ok");
