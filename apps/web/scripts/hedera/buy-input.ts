// bun --env-file=.env.local scripts/hedera/buy-input.ts [url]
// G3/B7: x407 buys one input (default: oracle7 HBAR-USD price+volatility, 0.01 HBAR) via x402 and logs an `input` message to HCS.
import { buyInput } from "../../src/lib/data/x402";
import { createHcsAdapter } from "../../src/lib/data/hcs";
const url = process.argv[2] ?? "https://oracle7-production.up.railway.app/quote/HBAR-USD";
const invoiceId = `input-${Date.now()}`;
const got = await buyInput(url, invoiceId);
console.log("paid", got.tinybar, "tinybar to", got.payTo, "tx", got.txId);
console.log(`https://hashscan.io/testnet/transaction/${got.txId}`);
console.log("data", JSON.stringify(got.data).slice(0, 400));
const hcs = createHcsAdapter();
const pub = await hcs.publish({
  v: 1, type: "input", stream: "external-revenue", epoch: 0,
  provider: { account: got.payTo }, amountTinybar: got.tinybar, invoiceId, txId: got.txId,
  reason: `x402 input: ${new URL(url).host}${new URL(url).pathname}`.slice(0, 120), ts: new Date().toISOString(),
});
console.log("hcs", pub);
process.exit(0);
