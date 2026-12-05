// B2 / Q3 spike: x407 signs an x402 `exact` HBAR payment for the provider's payTo; we POST it to Blocky402 /verify then /settle
// (the role of the resource server). Usage: node x402-spike.mjs [tinybar] [verify-only]
import { x402Client, x402HTTPClient } from "@x402/core/client";
import { ExactHederaScheme } from "@x402/hedera/exact/client";
import { createClientHederaSigner, PrivateKey } from "@x402/hedera";
import { load } from "./_secrets.mjs";
const F = "https://api.testnet.blocky402.com";
const o = load();
const amount = process.argv[2] ?? "100000";
const sup = await (await fetch(`${F}/supported`)).json();
const feePayer = sup.kinds.find((k) => k.network === "hedera:testnet").extra.feePayer;
const signer = createClientHederaSigner(o.x407.accountId, PrivateKey.fromStringECDSA(o.x407.privateKey), { network: "hedera:testnet" });
const client = new x402Client().register("hedera:*", new ExactHederaScheme(signer)).setSpendControls({ allowedAssets: [{ network: "hedera:testnet", asset: "0.0.0", maxAmountPerPayment: "100000000" }] });
const http = new x402HTTPClient(client);
const accepted = { scheme: "exact", network: "hedera:testnet", amount, asset: "0.0.0", payTo: o.provider.accountId, maxTimeoutSeconds: 120, extra: { feePayer } };
const required = { x402Version: 2, resource: { url: "https://example.invalid/x407-spike", description: "x407 spike", mimeType: "application/json" }, accepts: [accepted] };
const payload = await http.createPaymentPayload(required);
const body = { x402Version: 2, paymentPayload: payload, paymentRequirements: accepted };
const post = async (p) => { const r = await fetch(F + p, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); return { status: r.status, body: await r.json().catch(() => null) }; };
console.log("verify", JSON.stringify(await post("/verify")));
if (process.argv[3] !== "verify-only") console.log("settle", JSON.stringify(await post("/settle")));
process.exit(0);
