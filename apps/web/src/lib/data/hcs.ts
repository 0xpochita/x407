// HCS adapter (workstream B). One topic, two streams (`stream` field), schema = HcsMessage in contracts.ts.
import { PrivateKey, TopicCreateTransaction, TopicMessageSubmitTransaction } from "@hiero-ledger/sdk";
import type { HcsAdapter, HcsMessage, HcsRecord } from "./contracts";
import { hederaClient, mirror, parseKey } from "./hedera";

export const HCS_MAX_BYTES = 1024; // one HCS message without chunking

/** Remove undefined fields and check the size budget. Throws when the message does not fit one HCS message. */
export function encodeHcs(msg: HcsMessage): string {
  const json = JSON.stringify(msg);
  const size = Buffer.byteLength(json, "utf8");
  if (size > HCS_MAX_BYTES) throw new Error(`HCS message ${size} bytes exceeds ${HCS_MAX_BYTES}`);
  return json;
}

type MirrorMessage = { sequence_number: number; consensus_timestamp: string; message: string };

export function decodeHcs(m: MirrorMessage): HcsRecord | null {
  try {
    const body = JSON.parse(Buffer.from(m.message, "base64").toString("utf8")) as HcsMessage;
    if (body?.v !== 1 || typeof body.type !== "string") return null;
    return { ...body, sequenceNumber: m.sequence_number, consensusTimestamp: m.consensus_timestamp };
  } catch {
    return null; // not an x407 message (e.g. someone else submitted to a public topic)
  }
}

/** Create the x407 topic with x407's key as submit key, so only x407 can write. Returns the topic id. */
export async function createTopic(memo = "x407 credit ledger"): Promise<{ topicId: string; txId: string }> {
  const client = hederaClient();
  const key: PrivateKey = parseKey(process.env.HEDERA_PRIVATE_KEY!);
  const res = await new TopicCreateTransaction().setTopicMemo(memo).setSubmitKey(key.publicKey).execute(client);
  const receipt = await res.getReceipt(client);
  return { topicId: receipt.topicId!.toString(), txId: res.transactionId.toString() };
}

export function createHcsAdapter(): HcsAdapter {
  const topic = () => {
    const id = process.env.HCS_TOPIC_ID;
    if (!id) throw new Error("Missing HCS_TOPIC_ID");
    return id;
  };
  return {
    topicId: topic,

    async publish(msg) {
      const client = hederaClient();
      const res = await new TopicMessageSubmitTransaction().setTopicId(topic()).setMessage(encodeHcs(msg)).execute(client);
      const receipt = await res.getReceipt(client);
      if (receipt.status.toString() !== "SUCCESS") throw new Error(`HCS publish failed: ${receipt.status}`);
      return { sequenceNumber: Number(receipt.topicSequenceNumber), txId: res.transactionId.toString() };
    },

    // mirror node rejects gt:0, so use gte:(n+1). sinceSequence = last sequence already seen.
    async read(sinceSequence = 0) {
      const out: HcsRecord[] = [];
      let next: string | null = `/api/v1/topics/${topic()}/messages?sequencenumber=gte:${sinceSequence + 1}&order=asc&limit=100`;
      while (next) {
        const body: { messages: MirrorMessage[]; links?: { next?: string | null } } | null = await mirror(next);
        if (!body) break;
        for (const m of body.messages) {
          const r = decodeHcs(m);
          if (r) out.push(r);
        }
        next = body.links?.next ?? null;
      }
      return out;
    },
  };
}
