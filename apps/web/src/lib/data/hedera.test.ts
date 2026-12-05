// bun src/lib/data/hedera.test.ts — offline tests for B (guards, encoding, mirror helpers). Live checks: scripts/hedera/*.
import assert from "node:assert/strict";
import type { HcsMessage } from "./contracts";
import { decodeHcs, encodeHcs, HCS_MAX_BYTES } from "./hcs";
import { toMirrorTxId, isoToMirrorTs } from "./hedera";
import { summarize, verifyAndSettle, b64json } from "./demo-provider";
import { buyInput, createX402Adapter, memoryInvoiceStore } from "./x402";

process.env.HEDERA_ACCOUNT_ID = "0.0.11747695";

assert.equal(toMirrorTxId("0.0.7162784@1796484608.225783610"), "0.0.7162784-1796484608-225783610");
assert.equal(isoToMirrorTs("2026-12-05T10:00:00Z"), "1796464800.000000000");

// HCS encode/decode roundtrip with a real mirror-node message shape (topic 0.0.11747733, seq 1)
const msg: HcsMessage = { v: 1, type: "register", stream: "internal-ledger", epoch: 0, borrower: { label: "test", account: "0.0.11747706" }, ts: "2026-12-05T15:29:00.000Z" };
const rec = decodeHcs({ sequence_number: 1, consensus_timestamp: "1796484566.084858215", message: Buffer.from(encodeHcs(msg)).toString("base64") });
assert.equal(rec?.sequenceNumber, 1);
assert.equal(rec?.borrower?.label, "test");
assert.equal(decodeHcs({ sequence_number: 2, consensus_timestamp: "1.0", message: Buffer.from("not json").toString("base64") }), null);
assert.equal(decodeHcs({ sequence_number: 3, consensus_timestamp: "1.0", message: Buffer.from('{"v":2}').toString("base64") }), null);
assert.throws(() => encodeHcs({ ...msg, reason: "x".repeat(HCS_MAX_BYTES) }), /exceeds/);

// x402 guards fail before any network call
const pay = createX402Adapter({ fetchImpl: (async () => { throw new Error("network must not be called"); }) as never }).pay;
const base = { scheme: "exact", network: "hedera-testnet", maxAmountRequired: "100000", payTo: "0.0.11747708" };
await assert.rejects(pay({ ...base, scheme: "upto" }, "i1"), /unsupported/);
await assert.rejects(pay({ ...base, asset: "0.0.123" }, "i2"), /HBAR/);
await assert.rejects(pay({ ...base, maxAmountRequired: "1.5" }, "i3"), /integer/);
await assert.rejects(pay({ ...base, maxAmountRequired: "0" }, "i4"), /outside/);
await assert.rejects(pay({ ...base, maxAmountRequired: "999999999999" }, "i5"), /outside/);
await assert.rejects(pay({ ...base, payTo: "0.0.11747695" }, "i6"), /x407 account/);
await assert.rejects(pay({ ...base, payTo: "0xabc" }, "i7"), /account id/);
await assert.rejects(pay(base, ""), /invoiceId/);

// N3: a paid invoice is returned from the store and never re-signed
const store = memoryInvoiceStore();
await store.set("paid-1", { txId: "0.0.7162784@1796484608.225783610" });
const replay = createX402Adapter({ store, fetchImpl: (async () => { throw new Error("must not pay twice"); }) as never });
assert.equal((await replay.pay(base, "paid-1")).txId, "0.0.7162784@1796484608.225783610");

// B7: buyInput guards (fake fetch, no network)
const fake = (status: number, headers: Record<string, string> = {}) => (async () => new Response("{}", { status, headers })) as never;
await assert.rejects(buyInput("https://x.test/a", "b1", { fetchImpl: fake(200) }), /expected 402/);
await assert.rejects(buyInput("https://x.test/a", "b2", { fetchImpl: fake(402) }), /PAYMENT-REQUIRED/);
const reqHeader = (amount: string, payTo: string) => Buffer.from(JSON.stringify({ x402Version: 2, resource: { url: "https://x.test/a" }, accepts: [{ scheme: "exact", network: "hedera:testnet", amount, asset: "0.0.0", payTo, maxTimeoutSeconds: 120, extra: { feePayer: "0.0.7162784" } }] })).toString("base64");
await assert.rejects(buyInput("https://x.test/a", "b3", { fetchImpl: fake(402, { "payment-required": reqHeader("999999999", "0.0.11716440") }) }), /exceeds cap/);
await assert.rejects(buyInput("https://x.test/a", "b4", { fetchImpl: fake(402, { "payment-required": reqHeader("1000000", "0.0.11747695") }) }), /x407 account/);

// demo provider: deterministic service and term mismatch is rejected before any facilitator call
assert.deepEqual(summarize("x407 lends HBAR. It also logs to HCS."), { summary: "x407 lends HBAR.", words: 8, mode: "deterministic" });
const terms = { scheme: "exact", network: "hedera:testnet", amount: "10000000", asset: "0.0.0", payTo: "0.0.11747708", maxTimeoutSeconds: 120, extra: { feePayer: "0.0.7162784" } };
const nofetch = (async () => { throw new Error("facilitator must not be called"); }) as never;
assert.equal((await verifyAndSettle("xxx", terms, "u", nofetch)).ok, false);
const cheap = b64json({ accepted: { ...terms, amount: "1" } });
const r = await verifyAndSettle(cheap, terms, "u", nofetch);
assert.equal(r.ok === false && r.status, 402);

// sign-only keeps the same guards (no network, no facilitator)
const signer = createX402Adapter({ fetchImpl: (async () => { throw new Error("network must not be called"); }) as never });
await assert.rejects(signer.signPayment({ ...base, payTo: "0.0.11747695" }, "s1"), /x402 account|x407 account/);
await assert.rejects(signer.pay({ ...base, maxAmountRequired: "0" }, "s2", { settle: false }), /outside/);

console.log("hedera/hcs/x402 offline tests passed");
