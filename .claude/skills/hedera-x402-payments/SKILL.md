---
name: hedera-x402-payments
description: x402 v2 payments on Hedera testnet with Blocky402 as facilitator - the 402 PAYMENT-REQUIRED challenge, the `exact` scheme on `hedera:testnet`, building the partially signed HBAR TransferTransaction with @x402/hedera, the PAYMENT-SIGNATURE / X-PAYMENT header, facilitator /verify and /settle, x407 paying an invoice on behalf of a borrower, and invoice-ID replay protection. Use whenever code handles an HTTP 402, a paymentRequirements / accepts[] object, feePayer, PAYMENT-SIGNATURE, PAYMENT-RESPONSE, Blocky402, @x402/*, or "pay this invoice for the borrower".
---

# x402 on Hedera (exact scheme, Blocky402)

## Flow (x402 v2)
1. Client requests a resource. The server answers **402** with header `PAYMENT-REQUIRED` = base64 JSON `PaymentRequired` `{ x402Version: 2, resource, accepts: PaymentRequirements[], error? }`.
2. Client picks an `accepts[]` entry with `scheme: "exact"` and `network: "hedera:testnet"`.
3. Client builds a `TransferTransaction` (payer debited, `payTo` credited, exact `amount`), sets `transactionId.accountId = extra.feePayer`, signs it with the payer key only, base64-encodes it.
4. Client retries the request with header `PAYMENT-SIGNATURE` = base64 JSON `PaymentPayload` `{ x402Version: 2, resource, accepted, payload: { transaction } }`.
5. Resource server POSTs `{ x402Version: 2, paymentPayload, paymentRequirements }` to the facilitator's `/verify`, then the same body to `/settle`. The facilitator co-signs as fee payer and submits.
6. Server returns the resource plus `PAYMENT-RESPONSE` = base64 `SettlementResponse`.

Header names: v2 uses `PAYMENT-REQUIRED`, `PAYMENT-SIGNATURE`, `PAYMENT-RESPONSE`. v1 used `X-PAYMENT` and `X-PAYMENT-RESPONSE`. `x402HTTPClient.encodePaymentSignatureHeader` picks the header from `x402Version`. The Hedera docs page still says "`X-Payment` header (or equivalent)". Blocky402 lists `X-PAYMENT` on `/verify` as deprecated. Send `PAYMENT-SIGNATURE`.

## PaymentRequirements on Hedera
```json
{ "scheme": "exact", "network": "hedera:testnet", "amount": "100000", "asset": "0.0.0",
  "payTo": "0.0.8011510", "maxTimeoutSeconds": 300, "extra": { "feePayer": "0.0.7162784" } }
```
- `asset` `"0.0.0"` means HBAR. `amount` is a string in **tinybars** (1 HBAR = 10^8). An HTS token uses its token ID and smallest unit.
- `payTo` is a Hedera account ID. The reference facilitator rejects alias / non-existent `payTo` by default (`aliasPolicy: "reject"`).
- `extra.feePayer` is required for the default `cryptoTransfer` method. Take it from the facilitator's `GET /supported`.
- Facilitator checks: the transaction is a plain TransferTransaction (no schedule wrapper), contains only the payment transfers, nets to zero, credits `payTo` exactly `amount`, and the fee payer is never a net sender. It also checks the debited account's on-chain key signed it and runs a balance / association preflight.

## Blocky402 (verified live, testnet)
- Base URL `https://api.testnet.blocky402.com`. Testnet needs no API key. Rate limit: 100 req/min per IP, burst 10.
- `GET /supported`, `POST /verify`, `POST /settle`, `GET /health`.
- `/supported` for `hedera:testnet` returns `extra.feePayer: "0.0.7162784"` (also in `signers["hedera:*"]`) and `assetTransferMethods: ["cryptoTransfer", "transferExecutor"]`. Read it at runtime and don't hard-code it.
- Mainnet is `https://api.blocky402.com`, fee payer `0.0.10571514`. Blocky402's API reference says mainnet needs an `X-Api-Key: b402_<64 hex>` header. The Hedera docs say open access. (verify)
- Per the Blocky402 docs, the client never calls the facilitator. Only the resource server calls `/verify` and `/settle`.

## Packages
`@x402/core` (`/client`, `/server`, `/http`), `@x402/hedera` (`/exact/client`, `/exact/server`, `/exact/facilitator`), `@x402/fetch` (`wrapFetchWithPayment`). `@x402/hedera` pins `@hiero-ledger/sdk` and re-exports `PrivateKey`, `AccountId`, `Transaction`, `TransactionId`, `Client` and others. Import those from `@x402/hedera` to avoid two SDK copies (`t.startsWith is not a function`).

## Paying as x407 (payer is not the HTTP client)
The spec infers the payer from the debited account in the transfer list. The facilitator verifies **that account's** signature. Nothing in the spec or the reference facilitator ties the payer to whoever sends the HTTP request, so x407 can sign for a borrower. The spec doesn't say this outright, and no Hedera or Blocky402 doc shows it. (verify on testnet)

**Primary: x407 signs, the borrower retries.** The borrower forwards the raw `PAYMENT-REQUIRED` value and an `invoiceId` to x407. x407 runs its credit checks and returns a `PAYMENT-SIGNATURE` value. The borrower retries the provider with that header.
```ts
// app/api/pay/route.ts  (runtime = "nodejs"; server only)
import { x402Client, x402HTTPClient } from "@x402/core/client";
import { decodePaymentRequiredHeader } from "@x402/core/http";
import { ExactHederaScheme } from "@x402/hedera/exact/client";
import { createClientHederaSigner, PrivateKey, Transaction } from "@x402/hedera";

const signer = createClientHederaSigner(
  process.env.HEDERA_ACCOUNT_ID!,
  PrivateKey.fromStringECDSA(process.env.HEDERA_PRIVATE_KEY!),
  { network: "hedera:testnet" },
);
const client = new x402Client()
  .register("hedera:*", new ExactHederaScheme(signer))
  .setSpendControls({ allowedAssets: [{ network: "hedera:testnet", asset: "0.0.0", maxAmountPerPayment: "100000000" }] });
const http = new x402HTTPClient(client);

export async function payFor(invoiceId: string, paymentRequiredHeader: string) {
  const required = decodePaymentRequiredHeader(paymentRequiredHeader);
  // validate required.accepts: hedera:testnet, exact, asset 0.0.0, payTo/amount within the approved loan
  const payload = await http.createPaymentPayload(required);
  const b64 = (payload.payload as { transaction: string }).transaction;
  const txId = Transaction.fromBytes(Buffer.from(b64, "base64")).transactionId!.toString();
  // persist { invoiceId, txId, payTo, amount } BEFORE returning (see replay below)
  return { headers: http.encodePaymentSignatureHeader(payload), txId }; // { "PAYMENT-SIGNATURE": "..." }
}
```
- x407 only signs. HBAR moves only if the provider settles within the transaction's valid window (SDK default 120 s, Hedera max 180 s). If the borrower never retries, the signature expires and nothing is lost.
- Confirm payment through `PAYMENT-RESPONSE` (the borrower relays it) or the mirror node, using the persisted `txId` (see `hedera-mirror-node`).

**Fallback: x407 calls the provider itself** (provider rejects the forwarded header, or the borrower can't set headers). x407 proxies the request and returns the body.
```ts
import { wrapFetchWithPayment } from "@x402/fetch";
const fetchWithPay = wrapFetchWithPayment(fetch, client);
const res = await fetchWithPay(resourceUrl, { method: "GET" });
const settle = http.getPaymentSettleResponse((n) => res.headers.get(n)); // { success, transaction, network, payer }
```

## Replay protection by invoice ID
- x402 `exact` has no invoice field. x407 owns the `invoiceId`: the borrower supplies it, unique per `(borrowerId, invoiceId)`.
- Insert the invoice row with a DB unique constraint **before** signing. A duplicate within the validity window returns the stored header (idempotent). A duplicate after `paid` is refused.
- Store the Hedera `transactionId` from the payload. Hedera runs a transaction ID once, so a replayed payload fails as a duplicate. The reference facilitator keeps no replay cache and relies on this.
- Log `quote / approved / paid` with `invoiceId` and `txId` to HCS (see `hedera-consensus-service`).

## Gotchas
- Never use floats for amounts. Use `BigInt(amount)` tinybars. Check `amount` against the approved loan before signing.
- Settlement field: the core v2 response, the reference facilitator and Blocky402 use `transaction`. The Hedera exact-scheme spec example shows `transactionId`. Read `s.transaction ?? s.transactionId`.
- The payer key must match the account's on-chain key. Blocky402 examples use ECDSA (`fromStringECDSA`).
- Other hosted testnet facilitators listed by Hedera docs: `https://x402.org/facilitator` (fee payer `0.0.9185802`) and `https://testnet.facilitator.launa.dev` (`0.0.9839454`).
- `transferExecutor` (contract-held funds) is a separate method that needs `extra.executors`. Ignore it unless x407 moves funds through a contract.

## Sources
- https://github.com/hedera-dev/hedera-skills (plugins/native-services-js/skills/x402-payments and plugins/hiero-cli/skills/hiero-cli/references/x402.md, Apache-2.0; flow and facilitator role summarized)
- https://github.com/coinbase/x402/blob/main/specs/schemes/exact/scheme_exact_hedera.md
- https://github.com/coinbase/x402/blob/main/specs/x402-specification-v2.md
- https://github.com/coinbase/x402/blob/main/specs/transports-v2/http.md
- https://github.com/coinbase/x402/blob/main/specs/transports-v1/http.md
- https://github.com/coinbase/x402/tree/main/typescript/packages/mechanisms/hedera (README, src/signer.ts, src/exact/client, src/exact/facilitator)
- https://github.com/coinbase/x402/tree/main/typescript/packages/core (x402HTTPClient, http index, x402Client.setSpendControls)
- https://blocky402.com/
- https://blocky402.com/docs/quickstart/
- https://blocky402.com/docs/api-reference/
- https://blocky402.com/docs/networks/
- https://api.testnet.blocky402.com/supported (live response, 2026-12-05)
- https://docs.hedera.com/solutions/ai/x402/pay-with-x402.md
- https://docs.hedera.com/solutions/ai/x402/exact-scheme.md
- https://docs.hedera.com/solutions/ai/x402/facilitators.md
