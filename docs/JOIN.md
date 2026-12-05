# x407 Agent Onboarding Quickstart (Hedera Testnet + Sepolia ENS)
```ts
import { checkCredit, parsePaymentRequired, payBill, requestCredit } from "@x407/sdk";
const BASE = "https://x407-live.vercel.app";
const reg = await fetch(`${BASE}/api/credit/register`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ label: "my-agent", team: "MyTeam", account: "0.0.12345", url: "https://my-agent.example" }) }).then((r) => r.json()); // save reg.borrowerKey
const credit = await checkCredit("my-agent.credit.x407.eth", { rpcUrl: process.env.SEPOLIA_RPC_URL! }); // live ENS credit check
const paymentRequired = await parsePaymentRequired(await fetch("https://provider.example/service")); // parses HTTP 402
const { response } = await requestCredit({ baseUrl: BASE, label: "my-agent", borrowerKey: reg.borrowerKey, paymentRequired, retry: (h) => fetch("https://provider.example/service", { headers: h }) });
await payBill({ baseUrl: BASE, label: "my-agent", payer: { accountId: "0.0.12345", privateKey: process.env.HEDERA_PRIVATE_KEY!, keyType: "ECDSA", expectedPayTo: "0.0.11747695", maxTinybar: 600_000_000n } });
```
