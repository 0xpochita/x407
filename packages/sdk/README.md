# @x407/sdk

Node.js SDK for x407 testnet. Install workspace dependencies and run `pnpm --filter @x407/sdk build`. The caller must have a borrower key obtained during registration. Example (if the provider omits an invoice ID, supply a unique, stable ID for the attempt):

```ts
import { parsePaymentRequired, requestCredit } from "@x407/sdk";
import { randomUUID } from "node:crypto";
const url = "https://provider.example/service";
const first = await fetch(url);
const paymentRequired = await parsePaymentRequired(first, { invoiceId: randomUUID() });
const { response } = await requestCredit({ baseUrl: "https://x407.example", label: "nimbus", borrowerKey: process.env.BORROWER_KEY!, paymentRequired, retry: (headers) => fetch(url, { headers }) });
console.log(await response.text());
```

`checkCredit(name, {rpcUrl})` reads Sepolia ENS at request time; it returns null on missing or invalid records and propagates RPC/resolver errors. `findOffers(query, {rpcUrl, labels})` reads `x407.offer` and `x407.want` for supplied names; ENS does not enumerate labels. `payBill({baseUrl, label, payer})` pays a 402 bill directly on Hedera testnet and requests mirror-node settlement verification. Payer requires `accountId`, `privateKey`, `keyType`, `expectedPayTo` and `maxTinybar` (bigint): obtain the last two independently. A transfer can succeed even if verification fails; retry verification, not the payment. Never expose keys in logs or URLs.

For a sign-only x407 backend, `requestCredit` sends the returned payload as `PAYMENT-SIGNATURE` to the provider, which performs settlement. When a provider omits an invoice ID, pass a unique ID to `parsePaymentRequired(response, { invoiceId })` and persist it for the lifetime of the attempt. Never retry a failed or ambiguous payment with a new ID without checking the ledger. Provider-specific compatibility is not guaranteed. The x407 testnet demo provider was tested with [this transaction](https://hashscan.io/testnet/transaction/0.0.7162784@1796487119.337496934); it is an internal team-owned transaction, not external revenue. Public 402 data is untrusted: callers must verify provider, invoice, recipient and amount against their own policy before borrowing.

The demo at `scripts/agents/borrower.ts` requires `PROVIDER_URL`, `X407_BASE_URL`, `BORROWER_LABEL`, `BORROWER_KEY`, `PROVIDER_ACCOUNT_ID`, and integer `MAX_TINYBAR`. Configure its provider account and amount cap independently of the received invoice. It has not yet been tested with the live demo provider.
