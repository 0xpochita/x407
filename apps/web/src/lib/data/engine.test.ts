import assert from "node:assert/strict";
import { hbarToTinybar } from "./contracts";
import { createEngine, openDebt, pendingDecisions } from "./engine";
import { createStubs, STUB_SELF_ACCOUNT } from "./stubs";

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

console.log("engine ok");
