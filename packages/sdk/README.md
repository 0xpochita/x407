# @x407/sdk

Node.js SDK for x407 testnet. Install workspace dependencies and run `pnpm --filter @x407/sdk build`. The caller must have a borrower key obtained during registration. Example (the provider must supply a stable `invoiceId` in the 402 body or `x-invoice-id` header):

```ts
import { parsePaymentRequired, requestCredit } from "@x407/sdk";
const url = "https://provider.example/service";
const first = await fetch(url);
const paymentRequired = await parsePaymentRequired(first);
const { response } = await requestCredit({ baseUrl: "https://x407.example", label: "nimbus", borrowerKey: process.env.BORROWER_KEY!, paymentRequired, retry: (headers) => fetch(url, { headers }) });
console.log(await response.text());
```

`checkCredit(name, {rpcUrl})` reads Sepolia ENS at request time; it returns null on missing or invalid records and propagates RPC/resolver errors. `findOffers(query, {rpcUrl, labels})` reads `x407.offer` and `x407.want` for supplied names; ENS does not enumerate labels. `payBill({baseUrl, label, payer})` pays a 402 bill directly on Hedera testnet and requests mirror-node settlement verification. Payer requires `accountId`, `privateKey`, `keyType`, `expectedPayTo` and `maxTinybar` (bigint): obtain the last two independently. A transfer can succeed even if verification fails; retry verification, not the payment. Never expose keys in logs or URLs.

Provider compatibility is **not yet verified**: the backend currently settles via a facilitator and returns an x402 v2 signature, while this API retries with `X-PAYMENT`. A provider may expect `PAYMENT-SIGNATURE` or attempt to settle the same signed payment again. Do not claim E2E success until the provider contract and settlement flow are tested. Credit and payment errors can be ambiguous; check the ledger before any retry. Public 402 data is untrusted: callers must verify provider, invoice, recipient and amount against their own policy before borrowing.

The demo at `scripts/agents/borrower.ts` requires `PROVIDER_URL`, `X407_BASE_URL`, `BORROWER_LABEL`, `BORROWER_KEY`, `PROVIDER_ACCOUNT_ID`, and integer `MAX_TINYBAR`. Configure its provider account and amount cap independently of the received invoice. It has not yet been tested with the live demo provider.
