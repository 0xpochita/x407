// bun --env-file=.env.local scripts/hedera/x402-smoke.ts — live: pay 0.001 HBAR to the provider via adapter, repeat the same invoice.
import { createX402Adapter } from "../../src/lib/data/x402";
import { createHederaAdapter } from "../../src/lib/data/hedera";
import { load } from "./_secrets.mjs";
const provider = load().provider.accountId;
const x = createX402Adapter();
const h = createHederaAdapter();
const inv = `smoke-${Date.now()}`;
const a = await x.pay({ scheme: "exact", network: "hedera-testnet", maxAmountRequired: "100000", payTo: provider }, inv);
const b = await x.pay({ scheme: "exact", network: "hedera-testnet", maxAmountRequired: "100000", payTo: provider }, inv);
console.log("tx", a.txId, "replay same:", a.txId === b.txId, `https://hashscan.io/testnet/transaction/${a.txId}`);
await new Promise((r) => setTimeout(r, 7000));
const since = new Date(Date.now() - 120000).toISOString();
console.log("findPayment", await h.findPayment({ from: h.accountId(), to: provider, tinybar: 100000, sinceIso: since }));
console.log("x407 HBAR", await h.balanceHbar(), "fees(2m)", await h.feesPaidHbar(since));
process.exit(0);
