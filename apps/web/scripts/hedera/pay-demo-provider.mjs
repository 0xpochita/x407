// Pay the demo provider route as a role (default: test). Usage: node pay-demo-provider.mjs [role] [url]
import { x402Client, x402HTTPClient } from "@x402/core/client";
import { decodePaymentRequiredHeader } from "@x402/core/http";
import { ExactHederaScheme } from "@x402/hedera/exact/client";
import { createClientHederaSigner, PrivateKey } from "@x402/hedera";
import { load } from "./_secrets.mjs";
const role = process.argv[2] ?? "test";
const url = process.argv[3] ?? "http://localhost:3407/api/demo/provider/infer?text=x407%20is%20a%20credit%20agent.%20It%20lends%20HBAR.";
const o = load()[role];
const first = await fetch(url);
console.log("first", first.status);
const required = decodePaymentRequiredHeader(first.headers.get("payment-required"));
const signer = createClientHederaSigner(o.accountId, PrivateKey.fromStringECDSA(o.privateKey), { network: "hedera:testnet" });
const http = new x402HTTPClient(new x402Client().register("hedera:*", new ExactHederaScheme(signer)).setSpendControls({ allowedAssets: [{ network: "hedera:testnet", asset: "0.0.0", maxAmountPerPayment: "100000000" }] }));
const payload = await http.createPaymentPayload(required);
const res = await fetch(url, { headers: http.encodePaymentSignatureHeader(payload) });
console.log("paid", res.status, JSON.stringify(await res.json()));
console.log("payment-response", http.getPaymentSettleResponse((n) => res.headers.get(n)));
process.exit(0);
