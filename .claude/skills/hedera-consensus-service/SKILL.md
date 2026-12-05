---
name: hedera-consensus-service
description: Hedera Consensus Service (HCS) for the x407 decision log - TopicCreateTransaction, TopicMessageSubmitTransaction with JSON payloads, submit keys, the 1024-byte chunk limit, hash-chained audit entries, and reading messages back. Use when creating an HCS topic, logging a credit decision, handling message size or chunking, or replaying or verifying the topic.
---

# Hedera Consensus Service (HCS)

Imports are shown from `@hashgraph/sdk`. With `@hiero-ledger/sdk` the API is the same (see `hedera-sdk-js`). `hedera()`, `operatorKey` and `operatorId` come from `apps/web/lib/hedera.ts`.

## Create the decision topic (one-time script)
```ts
import { TopicCreateTransaction } from "@hashgraph/sdk";

const res = await new TopicCreateTransaction()
  .setTopicMemo("x407 decisions v1")       // public, max 100 bytes
  .setSubmitKey(operatorKey.publicKey)      // only x407 can write; anyone can read
  .setAdminKey(operatorKey.publicKey)       // omit to make the topic immutable (no update or delete)
  .execute(hedera());
const topicId = (await res.getReceipt(hedera())).topicId!.toString();
// store as HEDERA_TOPIC_ID; link https://hashscan.io/testnet/topic/<id>
```
- With no `submitKey`, anyone can post to the topic. With one set, a submit not signed by that key fails with `INVALID_SIGNATURE`.
- With no `adminKey`, the topic is immutable.
- Auto-renew period is about 30 to 92 days. Values outside that range fail with `AUTORENEW_DURATION_NOT_IN_RANGE`.
- The mirror node needs a few seconds to see a new topic. The official snippet waits 6 s before using it.

## Submit a JSON decision
```ts
import { TopicMessageSubmitTransaction, TopicId } from "@hashgraph/sdk";
import { createHash } from "node:crypto";

const ZERO = "0".repeat(64);
let lastHash = ZERO; // persist it; or rebuild it from the last mirror message

export async function logDecision(fields: Record<string, unknown>) {
  // Fixed key order: the bytes you publish are the bytes the next entry hashes.
  const entry = { v: 1, ...fields, prev: lastHash };
  const bytes = Buffer.from(JSON.stringify(entry), "utf8");
  if (bytes.length > 1024) throw new Error("decision > 1024 bytes; hash large payloads instead");

  const res = await new TopicMessageSubmitTransaction()
    .setTopicId(TopicId.fromString(process.env.HEDERA_TOPIC_ID!))
    .setMessage(bytes)
    .execute(hedera()); // the operator is the submit key, so it signs automatically
  const r = await res.getReceipt(hedera());
  lastHash = createHash("sha256").update(bytes).digest("hex");
  return { seq: r.topicSequenceNumber!.toString(), txId: res.transactionId.toString() };
}
```
- Suggested fields: `event` (`quote|approved|denied|paid|repaid|defaulted`), `loanId`, `borrower`, `amountTinybar` (as a string), `invoice`, `tx` (the payment transaction ID or `null`), `result`, `reason`.
- Publish entries **one at a time, in order** (a serialized queue). Read `prev` when you publish, not when you build the entry.
- Keep one transaction ID across retries (`TransactionId.generate(operatorId)` then `.setTransactionId(id)`). If a response is lost, the retry is then rejected as a duplicate instead of logged twice.
- Log the decision **after** the action it records, so the entry can carry that action's transaction ID and result.
- Never put PII or documents on the topic. Publish a SHA-256 of the document instead.
- If someone other than the operator holds the submit key, use `.freezeWith(client)`, then `.sign(submitKey)`, then `.execute(client)`.

## Size limits and chunking
- An HCS message is at most **1024 bytes** per chunk. The SDK splits larger messages automatically: default chunk size is 1024 bytes and default max chunks is 20. Change them with `setChunkSize()` and `setMaxChunks()`.
- Each chunk is its own transaction and its own mirror row, with a `chunk_info` field. `execute()` returns the first chunk's response. `executeAll(client)` returns every chunk's response (per hedera-skills).
- For simple replay, keep each decision in one chunk under 1024 bytes. The whole transaction is also capped at 6 KiB.
- Cost: about $0.0001 USD per submit. A topic with custom fees costs about $0.05.

## Read back (prefer the mirror node REST API in route handlers)
```ts
const MIRROR = "https://testnet.mirrornode.hedera.com";
export async function readDecisions(topicId: string, afterSeq = 0) {
  const out: { seq: number; ts: string; payer: string; entry: unknown; raw: Buffer }[] = [];
  let url: string | null =
    `${MIRROR}/api/v1/topics/${topicId}/messages?order=asc&limit=100&sequencenumber=gt:${afterSeq}`;
  while (url) {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error(`mirror ${res.status}`);
    const body = await res.json();
    for (const m of body.messages) {
      const raw = Buffer.from(m.message, "base64"); // the message field is base64
      let entry: unknown = null;
      try { entry = JSON.parse(raw.toString("utf8")); } catch { /* not ours: keep raw */ }
      out.push({ seq: m.sequence_number, ts: m.consensus_timestamp, payer: m.payer_account_id, entry, raw });
    }
    url = body.links?.next ? new URL(body.links.next, MIRROR).toString() : null;
  }
  return out;
}
```
- Verify the trail:
  - Sequence numbers run 1, 2, 3 with no gaps.
  - Each `prev` equals the SHA-256 of the previous message's exact bytes.
  - Each referenced `tx` exists on the mirror node with the claimed result (see `hedera-mirror-node`).
- Single message by number: `GET /api/v1/topics/{id}/messages/{sequenceNumber}`. Topic info: `GET /api/v1/topics/{id}`.
- A long-lived worker (not a serverless handler) can stream with `new TopicMessageQuery().setTopicId(id).setStartTime(0).subscribe(client, onError, onMessage)`. The 3-argument signature comes from hedera-skills, while the docs show `(client, onNext)`, so (verify). Decode with `Buffer.from(msg.contents).toString("utf8")`, and call `handle.unsubscribe()` when done.

## Gotchas
- Messages are immutable and ordered. Sequence numbers start at 1.
- HCS proves order and timestamp. It does not prove an entry is true, so cross-check every `tx` against the ledger.
- Statuses: `INVALID_TOPIC_ID`, `TOPIC_DELETED`, `INVALID_SIGNATURE`, `UNAUTHORIZED`.

## Sources
- https://docs.hedera.com/native/consensus/create-topic.md
- https://docs.hedera.com/native/consensus/submit-message.md
- https://docs.hedera.com/native/consensus/get-message.md
- https://docs.hedera.com/native/tutorials/consensus/query-mirror-node.md
- https://docs.hedera.com/reference/rest-api/topics/index.md
- https://docs.hedera.com/api-reference/topics/list-topic-messages-by-id.md
- https://docs.hedera.com/native/transactions/modify-fields.md
- https://docs.hedera.com/solutions/finance/hcs-audit-trail.md
- https://docs.hedera.com/solutions/finance/settle-dvp.md
- https://docs.hedera.com/llms.txt
- https://github.com/hedera-dev/hedera-code-snippets (hcs-topic-permissioned-write)
- https://github.com/hedera-dev/hedera-skills (plugins/native-services-js/skills/hedera-consensus-service, Apache-2.0; chunking, executeAll and subscription details adapted and summarized, not copied verbatim)
