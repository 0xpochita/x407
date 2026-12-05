---
name: hedera-mirror-node
description: Hedera mirror node REST API for x407 - account balance, transactions by account, a single transaction by ID, topic messages, schedules, pagination via links.next, base64 decoding, and verifying that a repayment actually landed before marking a loan repaid. Use when calling testnet.mirrornode.hedera.com, reading balances (AccountBalanceQuery is gone), polling for settlement, or checking a payment.
---

# Hedera Mirror Node REST API

Base URL: `https://testnet.mirrornode.hedera.com`. No auth is needed. All paths are under `/api/v1`. There is a Swagger UI at `/api/v1/docs/`.

## Rules
- **Eventual consistency.** The mirror node ingests data a few seconds after consensus. Right after `getReceipt()`, you may get a 404 or stale data. Poll with backoff, and treat 404 as "not yet" for about 30 s.
- Public mainnet is throttled at 50 requests per second per IP. No testnet figure is documented, so poll politely and use `cache: "no-store"` in Next.js.
- Retry only on 408, 429 and 5xx. Any other 4xx is a bad request.
- Entity IDs are `shard.realm.num`. Timestamps are strings in `"seconds.nanos"` form. Amounts are int64 tinybars, or a token's smallest unit.
- **Transaction ID format differs from the SDK**: the SDK uses `0.0.1234@1700000000.123456789`, the REST API uses `0.0.1234-1700000000-123456789`.

```ts
export const MIRROR = "https://testnet.mirrornode.hedera.com";
export const toMirrorTxId = (sdkId: string) => {
  const [payer, ts] = sdkId.split("?")[0].split("@");
  const [s, n] = ts.split(".");
  return `${payer}-${s}-${n}`;
};
export async function mirror<T>(path: string): Promise<T | null> {
  const res = await fetch(new URL(path, MIRROR), { cache: "no-store" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`mirror ${res.status} ${path}`);
  return res.json() as Promise<T>;
}
```

## Endpoints used by x407
| Need | Endpoint | Key fields |
| - | - | - |
| HBAR + token balance | `GET /api/v1/accounts/{idOrEvmAddress}` | `balance.balance` (tinybars), `balance.tokens[] {token_id, balance}` |
| Balance snapshot | `GET /api/v1/balances?account.id={id}` | used by `MirrorNodeAccountBalanceQuery` |
| Token relationships | `GET /api/v1/accounts/{id}/tokens` | association check |
| Transactions list | `GET /api/v1/transactions?account.id=&transactiontype=&result=&type=&timestamp=&order=&limit=` | `transactions[]`, `links.next` |
| One transaction | `GET /api/v1/transactions/{0.0.x-s-n}` (`?nonce=0`, `?scheduled=true`) | `transactions[]` (array, see below) |
| Topic messages | `GET /api/v1/topics/{id}/messages?sequencenumber=gt:N&order=asc` | `messages[] {sequence_number, consensus_timestamp, message (base64), payer_account_id, running_hash, chunk_info}` |
| One message | `GET /api/v1/topics/{id}/messages/{sequenceNumber}` | |
| Schedule | `GET /api/v1/schedules/{id}` | `executed_timestamp`, `deleted`, `expiration_time`, `wait_for_expiry`, `signatures` |

- Transaction fields: `transaction_id`, `consensus_timestamp`, `name` (for example `CRYPTOTRANSFER`, `CONSENSUSSUBMITMESSAGE`, `SCHEDULECREATE`), `result` (`"SUCCESS"`...), `transfers[] {account, amount, is_approval}`, `token_transfers[] {token_id, account, amount}`, `nft_transfers[]`, `memo_base64`, `charged_tx_fee`, `scheduled`, `nonce`, `parent_consensus_timestamp`.
- Filters: `account.id`, `timestamp` and `sequencenumber` accept `eq:`, `ne:`, `gt:`, `gte:`, `lt:` and `lte:`. `result=success|fail`. `type=credit|debit`. `transactiontype=CRYPTOTRANSFER`.
- `/accounts/{id}` returns at most 1000 token balances. `/balances` returns at most 50 per account.

## Pagination
`limit` defaults to 25 and can be at most 100. Follow `links.next` until it is `null`. Resolve it against the base URL, which works whether `next` is relative or absolute.
```ts
export async function* pages<T>(path: string, key: string) {
  let next: string | null = path;
  while (next) {
    const body: any = await mirror(next);
    if (!body) return;
    yield* body[key] as T[];
    next = body.links?.next ?? null;
  }
}
// for await (const tx of pages(`/api/v1/transactions?account.id=${treasury}&type=credit&result=success&order=asc&limit=100&timestamp=gt:${cursor}`, "transactions")) {...}
```

## Base64
- `message` in topic messages and `memo_base64` in transactions are base64.
- Decode with `Buffer.from(b64, "base64").toString("utf8")`. In the browser, use `TextDecoder` on `Uint8Array.from(atob(b64), c => c.charCodeAt(0))`.

## Verify a repayment before marking a loan repaid
Never trust a client-supplied "paid" flag or a transaction ID by itself. Check the ledger:
```ts
type MirrorTx = { transaction_id: string; name: string; result: string; consensus_timestamp: string;
  nonce: number; scheduled: boolean; memo_base64: string | null;
  transfers: { account: string; amount: number }[] };

export async function verifyRepayment(p: { sdkTxId: string; borrower: string; treasury: string;
  minTinybar: bigint; memo: string; notBefore: string /* "s.n" loan start */ }) {
  const body = await mirror<{ transactions: MirrorTx[] }>(`/api/v1/transactions/${toMirrorTxId(p.sdkTxId)}?nonce=0`);
  if (!body) return { ok: false, reason: "not indexed yet" } as const;      // retry later
  const tx = body.transactions.find(t => t.result === "SUCCESS");           // duplicates share the ID
  if (!tx) return { ok: false, reason: body.transactions[0]?.result ?? "missing" } as const;
  if (tx.name !== "CRYPTOTRANSFER") return { ok: false, reason: "wrong type" } as const;
  const net = (acct: string) =>
    tx.transfers.filter(t => t.account === acct).reduce((s, t) => s + BigInt(t.amount), 0n);
  if (net(p.treasury) < p.minTinybar) return { ok: false, reason: "underpaid" } as const;
  if (net(p.borrower) >= 0n) return { ok: false, reason: "not paid by borrower" } as const;
  const memo = tx.memo_base64 ? Buffer.from(tx.memo_base64, "base64").toString("utf8") : "";
  if (memo !== p.memo) return { ok: false, reason: "memo mismatch" } as const;
  if (tsLess(tx.consensus_timestamp, p.notBefore)) return { ok: false, reason: "predates loan" } as const;
  return { ok: true, consensusTimestamp: tx.consensus_timestamp } as const;
}
const tsLess = (a: string, b: string) => {
  const f = (t: string) => { const [s, n = "0"] = t.split("."); return BigInt(s) * 1_000_000_000n + BigInt(n.padEnd(9, "0")); };
  return f(a) < f(b);
};
```
- **Idempotency.** Store the verified `transaction_id` with a unique constraint, so one payment can never repay two loans.
- Duplicate submissions show up as extra entries with the same transaction ID. Only one of them is `SUCCESS`.
- Treasury `net` already excludes fees: node and network fees go to other accounts.
- If the borrower pays without a known transaction ID, scan the treasury with `type=credit&result=success&timestamp=gt:<cursor>` and match on memo. Store the last `consensus_timestamp` as the cursor.
- JSON numbers lose precision above 2^53. That is fine for testnet tinybars, but convert with `BigInt` before doing arithmetic.
- After writing to the DB, log `repaid` to HCS with the transaction ID (see `hedera-consensus-service`).

## Settlement of a schedule
Poll `GET /api/v1/schedules/{id}`:
- `executed_timestamp` is set: fetch `GET /api/v1/transactions?timestamp=<executed_timestamp>` and check `result`.
- `deleted` is `true`: the schedule was cancelled.
- Past `expiration_time` with no execution: the schedule expired.

## Sources
- https://docs.hedera.com/operators/mirror-node/index.md
- https://docs.hedera.com/learn/core-concepts/mirror-nodes.md
- https://docs.hedera.com/reference/rest-api/index.md
- https://docs.hedera.com/reference/rest-api/transactions/index.md
- https://docs.hedera.com/reference/rest-api/topics/index.md
- https://docs.hedera.com/api-reference/transactions/get-transaction-by-id.md
- https://docs.hedera.com/api-reference/transactions/list-transactions.md
- https://docs.hedera.com/api-reference/topics/list-topic-messages-by-id.md
- https://docs.hedera.com/api-reference/accounts/get-account-by-alias-id-or-evm-address.md
- https://docs.hedera.com/api-reference/schedules/get-schedule-by-id.md
- https://docs.hedera.com/native/accounts/get-balance.md
- https://docs.hedera.com/native/tokens/get-balance.md
- https://docs.hedera.com/native/tutorials/consensus/query-mirror-node.md
- https://docs.hedera.com/solutions/finance/settle-dvp.md
- https://docs.hedera.com/solutions/finance/hcs-audit-trail.md
- https://docs.hedera.com/_llms/reference.txt
- https://github.com/hedera-dev/hedera-code-snippets (is-associated-js)
