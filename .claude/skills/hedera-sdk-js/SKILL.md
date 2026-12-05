---
name: hedera-sdk-js
description: Hedera JavaScript SDK basics for x407 on testnet - building a Client from HEDERA_ACCOUNT_ID / HEDERA_PRIVATE_KEY, ECDSA vs ED25519 key parsing, HBAR TransferTransaction, receipts, transaction IDs, idempotent retries and HashScan links. Use whenever code imports @hashgraph/sdk or @hiero-ledger/sdk, creates a Client, sends HBAR, reads a receipt, or formats a transaction ID or HashScan URL.
---

# Hedera JS SDK (testnet)

## Package: read this first
- Current docs say to import from `@hiero-ledger/sdk`. New releases ship there. The class names are the same as in `@hashgraph/sdk`, so switching only changes the import line.
- `@hashgraph/sdk` on npm stops at 2.81.0 (checked on the npm registry, not in the docs). `MirrorNodeAccountBalanceQuery` needs 2.87.0+.
- `AccountBalanceQuery` **no longer works**. Consensus node release v0.77 removed it (testnet 2026-09-15). If you stay on `@hashgraph/sdk`, read balances from the mirror node REST API (see `hedera-mirror-node`). If you switch packages, use `MirrorNodeAccountBalanceQuery`.
- Install with pnpm in the workspace that uses it: `pnpm --filter @x407/web add @hashgraph/sdk` (or `@hiero-ledger/sdk`).

## Client from env (server only)
Keys come only from env vars. Never use the `NEXT_PUBLIC_` prefix, and never import this module from a client component. The SDK talks gRPC, so run it in the Node.js runtime, not Edge (verify).

```ts
// apps/web/lib/hedera.ts
import { AccountId, Client, PrivateKey } from "@hashgraph/sdk";

function req(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env ${name}`);
  return v;
}

// Portal keys are DER strings: ECDSA starts "3030...", ED25519 starts "302e...".
// Raw 64-hex keys carry no type info, so the type must be explicit.
export function parseKey(raw: string, type = process.env.HEDERA_KEY_TYPE ?? "ECDSA"): PrivateKey {
  return type.toUpperCase() === "ED25519"
    ? PrivateKey.fromStringED25519(raw)
    : PrivateKey.fromStringECDSA(raw);
}

export const operatorId = AccountId.fromString(req("HEDERA_ACCOUNT_ID"));
export const operatorKey = parseKey(req("HEDERA_PRIVATE_KEY"));

let client: Client | undefined;
export function hedera(): Client {
  client ??= Client.forTestnet().setOperator(operatorId, operatorKey);
  return client;
}
```

- ECDSA secp256k1 is the recommended key type. ED25519 is supported but not recommended for new work.
- `PrivateKey.fromStringDer(raw)` also parses DER strings. The official snippets use it.
- The operator pays fees and signs by default on `execute()`. `client.setDefaultMaxTransactionFee(new Hbar(n))` raises the fee cap.
- `Client.forName("testnet")` also works. Call `client.close()` only in scripts, not in a long-lived server.

## HBAR transfer + receipt
```ts
import { Hbar, TransferTransaction } from "@hashgraph/sdk";

const amount = Hbar.fromTinybars(150_000_000); // 1 HBAR = 100,000,000 tinybars
const tx = await new TransferTransaction()
  .addHbarTransfer(operatorId, amount.negated())
  .addHbarTransfer(payTo, amount)
  .setTransactionMemo(`x407:${invoiceId}`) // public, max 100 chars
  .execute(hedera());

const receipt = await tx.getReceipt(hedera());
const status = receipt.status.toString(); // "SUCCESS"
const txId = tx.transactionId.toString(); // "0.0.1234@1700000000.123456789"
```
- The transfer list must net to zero.
- Limits: at most 10 HBAR adjustments, 10 fungible token adjustments and 10 NFT changes per transfer, and 20 in total including custom fees.
- Every account that is debited must sign, and so must the fee payer.
- Use integer tinybars (`bigint` or `Long`) for money. Never use floats.
- Receipts are free and can be fetched for about 3 minutes after submit. After that, use the mirror node.
- Receipt fields: `status`, `accountId`, `topicId`, `tokenId`, `scheduleId`, `scheduledTransactionId`, `topicSequenceNumber`, `topicRunningHash`, `serials`.
- To read a failed status without throwing, use `new TransactionReceiptQuery().setTransactionId(id).setValidateStatus(false).execute(client)`. The DvP template does this.

## Transaction IDs, idempotency, limits
- Format: `<payer>@<seconds>.<nanos>`. Scheduled IDs end with `?scheduled`. Child transactions add `/<nonce>`.
- Two transactions with the same ID take effect only once. The second fails as a duplicate. Use this for safe payment retries:
```ts
import { TransactionId } from "@hashgraph/sdk";
const id = TransactionId.generate(operatorId); // persist id.toString() BEFORE submitting
const frozen = await new TransferTransaction()
  /* ...transfers... */
  .setTransactionId(id)
  .freezeWith(hedera());
// on retry: rebuild with TransactionId.fromString(savedId), then query its receipt
```
- Valid duration: 120 s by default, 180 s at most. A frozen transaction must reach the network within that window.
- The whole transaction can be at most 6 KiB.

## Multi-signature (another account must sign)
```ts
const frozen = await new TransferTransaction()
  .addHbarTransfer(borrowerId, amount.negated())
  .addHbarTransfer(operatorId, amount)
  .freezeWith(hedera());
const signed = await frozen.sign(borrowerKey); // chain .sign() once per required key
const res = await signed.execute(hedera());
```
- Offline hand-off: use `signed.toBytes()`, then `Transaction.fromBytes(bytes)` → `.sign(key)` → `.execute(client)`.
- For signatures collected over time, use a schedule (see `hedera-tokens-scheduled`).

## HashScan links
```ts
export const hashscanTx = (txId: string) => `https://hashscan.io/testnet/transaction/${txId}`;
export const hashscanTopic = (topicId: string) => `https://hashscan.io/testnet/topic/${topicId}`;
```
- The documented form is the SDK ID string (`0.0.x@s.n`) in the URL.
- Paths for accounts, tokens and schedules (`/account/`, `/token/`, `/schedule/`) are (verify).
- The mirror node REST API uses a different ID format, `0.0.x-s-n`. See `hedera-mirror-node`.

## Common statuses
`SUCCESS`, `INVALID_SIGNATURE`, `INSUFFICIENT_PAYER_BALANCE` (verify), `INVALID_ACCOUNT_AMOUNTS`, `ACCOUNT_ID_DOES_NOT_EXIST`, `TOKEN_NOT_ASSOCIATED_TO_ACCOUNT`.

## Sources
- https://docs.hedera.com/llms.txt
- https://docs.hedera.com/native/quickstart/javascript.md
- https://docs.hedera.com/native/fundamentals/client.md
- https://docs.hedera.com/native/keys/import-key.md
- https://docs.hedera.com/learn/core-concepts/keys.md
- https://docs.hedera.com/native/accounts/transfer.md
- https://docs.hedera.com/native/accounts/get-balance.md
- https://docs.hedera.com/native/transactions/receipt.md
- https://docs.hedera.com/native/transactions/transaction-id.md
- https://docs.hedera.com/native/transactions/modify-fields.md
- https://docs.hedera.com/networks/community-mirror-nodes-explorers.md
- https://docs.hedera.com/solutions/finance/settle-dvp.md
- https://docs.hedera.com/solutions/finance/hcs-audit-trail.md
- https://docs.hedera.com/solutions/tools/code-repo
- https://github.com/hedera-dev/hedera-code-snippets (associate-token-js-sdk, hcs-topic-permissioned-write, crypto-intermediary)
- https://github.com/hedera-dev/hedera-skills (plugins/native-services-js/skills/x402-payments, Apache-2.0; tinybar guidance summarized)
