// Hedera adapter (workstream B). Server only: reads keys from env, never import in a client component.
import { AccountId, Client, Hbar, PrivateKey, TransferTransaction } from "@hiero-ledger/sdk";
import type { HederaAdapter } from "./contracts";

export const mirrorUrl = () => process.env.MIRROR_NODE_URL ?? "https://testnet.mirrornode.hedera.com";

export const hashscanTx = (txId: string) => `https://hashscan.io/testnet/transaction/${txId}`;
export const hashscanTopic = (topicId: string) => `https://hashscan.io/testnet/topic/${topicId}`;
export const hashscanAccount = (id: string) => `https://hashscan.io/testnet/account/${id}`;

/** SDK id `0.0.1@1700000000.123456789` -> mirror id `0.0.1-1700000000-123456789`. */
export function toMirrorTxId(sdkId: string): string {
  const [payer, ts] = sdkId.split("?")[0].split("@");
  const [s, n] = ts.split(".");
  return `${payer}-${s}-${n}`;
}

/** GET on the mirror node. 404 -> null, 408/429/5xx and network errors retried a few times, other errors throw. */
export async function mirror<T>(path: string, tries = 3): Promise<T | null> {
  for (let i = 0; ; i++) {
    let res: Response;
    try {
      res = await fetch(new URL(path, mirrorUrl()), { cache: "no-store", signal: AbortSignal.timeout(10_000) });
    } catch (e) {
      // Connection reset or timeout: this is a read, so try again.
      if (i + 1 < tries) {
        await new Promise((r) => setTimeout(r, 300 * (i + 1)));
        continue;
      }
      throw e;
    }
    if (res.status === 404) return null;
    if (res.ok) return (await res.json()) as T;
    if (i + 1 < tries && (res.status === 408 || res.status === 429 || res.status >= 500)) {
      await new Promise((r) => setTimeout(r, 500 * 2 ** i));
      continue;
    }
    throw new Error(`mirror ${res.status} ${path}`);
  }
}

export async function* mirrorPages<T>(path: string, key: string): AsyncGenerator<T> {
  let next: string | null = path;
  while (next) {
    const body: Record<string, unknown> | null = await mirror(next);
    if (!body) return;
    yield* body[key] as T[];
    next = (body.links as { next?: string | null } | undefined)?.next ?? null;
  }
}

export function parseKey(raw: string, type = process.env.HEDERA_KEY_TYPE ?? "ECDSA"): PrivateKey {
  const hex = raw.replace(/^0x/, "");
  if (raw.startsWith("30")) return PrivateKey.fromStringDer(raw);
  return type.toUpperCase() === "ED25519" ? PrivateKey.fromStringED25519(hex) : PrivateKey.fromStringECDSA(hex);
}

let cached: Client | undefined;
export function hederaClient(): Client {
  if (cached) return cached;
  const id = process.env.HEDERA_ACCOUNT_ID;
  const pk = process.env.HEDERA_PRIVATE_KEY;
  if (!id || !pk) throw new Error("Missing HEDERA_ACCOUNT_ID / HEDERA_PRIVATE_KEY");
  cached = Client.forTestnet().setOperator(AccountId.fromString(id), parseKey(pk));
  return cached;
}

type MirrorAccount = { balance: { balance: number } };
type MirrorTx = {
  transaction_id: string;
  name: string;
  result: string;
  consensus_timestamp: string;
  charged_tx_fee: number;
  transfers: { account: string; amount: number }[];
};

/** "2026-12-05T10:00:00Z" -> "1796464800.000000000" for mirror timestamp filters. */
export const isoToMirrorTs = (iso: string) => `${Math.floor(new Date(iso).getTime() / 1000)}.000000000`;

export function createHederaAdapter(): HederaAdapter {
  const self = () => process.env.HEDERA_ACCOUNT_ID!;
  return {
    accountId: self,

    async balanceHbar(accountId = self()) {
      const acc = await mirror<MirrorAccount>(`/api/v1/accounts/${accountId}`);
      if (!acc) return 0;
      return acc.balance.balance / 1e8;
    },

    async feesPaidHbar(sinceIso) {
      // Fee payer is the first account of the transaction id; charged_tx_fee is in tinybars.
      const ts = sinceIso ? `&timestamp=gte:${isoToMirrorTs(sinceIso)}` : "";
      let total = 0;
      for await (const tx of mirrorPages<MirrorTx>(
        `/api/v1/transactions?account.id=${self()}&type=debit&result=success&order=asc&limit=100${ts}`,
        "transactions",
      )) {
        if (tx.transaction_id.startsWith(`${self()}-`)) total += tx.charged_tx_fee;
      }
      return total / 1e8;
    },

    async transferHbar(to, tinybar, memo) {
      if (!Number.isSafeInteger(tinybar) || tinybar <= 0) throw new Error("tinybar must be a positive integer");
      const client = hederaClient();
      const from = AccountId.fromString(self());
      const amt = Hbar.fromTinybars(tinybar);
      const tx = new TransferTransaction().addHbarTransfer(from, amt.negated()).addHbarTransfer(to, amt);
      if (memo) tx.setTransactionMemo(memo.slice(0, 100));
      const res = await tx.execute(client);
      const receipt = await res.getReceipt(client);
      if (receipt.status.toString() !== "SUCCESS") throw new Error(`transfer failed: ${receipt.status}`);
      return { txId: res.transactionId.toString() };
    },

    async findPayment({ from, to, tinybar, sinceIso }) {
      const q = `/api/v1/transactions?account.id=${to}&type=credit&result=success&order=asc&limit=100&timestamp=gte:${isoToMirrorTs(sinceIso)}`;
      for await (const tx of mirrorPages<MirrorTx>(q, "transactions")) {
        if (tx.name !== "CRYPTOTRANSFER") continue;
        const credit = tx.transfers.find((t) => t.account === to)?.amount ?? 0;
        const debit = tx.transfers.find((t) => t.account === from)?.amount ?? 0;
        if (credit >= tinybar && debit < 0) return { txId: tx.transaction_id };
      }
      return null;
    },
  };
}
