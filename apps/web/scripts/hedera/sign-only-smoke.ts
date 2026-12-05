// bun scripts/hedera/sign-only-smoke.ts [role]  — needs `next dev -p 3407` running.
// F2.5: sign as <role> WITHOUT the facilitator, send the header to the demo provider, which settles. Checks txId is deterministic.
import { load } from "./_secrets.mjs";
const role = process.argv[2] ?? "test";
const me = load()[role];
process.env.HEDERA_ACCOUNT_ID = me.accountId;
process.env.HEDERA_PRIVATE_KEY = me.privateKey;
const { createX402Adapter } = await import("../../src/lib/data/x402");
const url = "http://localhost:3407/api/demo/provider/infer?text=sign%20only%20test.%20Second%20sentence.";
const first = await fetch(url);
const req = (await first.json()).paymentRequirements[0];
const x = createX402Adapter();
const signed = await x.signPayment(req, `signonly-${Date.now()}`);
console.log("signed (not settled) txId:", signed.txId);
const res = await fetch(url, { headers: { "PAYMENT-SIGNATURE": signed.paymentHeader! } });
const body = await res.json();
console.log("provider", res.status, JSON.stringify(body));
console.log("txId match:", body.txId === signed.txId, `https://hashscan.io/testnet/transaction/${body.txId}`);
process.exit(0);
