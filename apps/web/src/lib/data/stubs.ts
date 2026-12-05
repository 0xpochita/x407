// In-memory adapters for mock mode and tests. Nothing here touches a network;
// every transaction id starts with "stub-" so it can never pass as on-chain proof.
import { agents as mockAgents, hcsFees, x407Balance, type Agent } from "../mock";
import { hbarToTinybar, type CreditRecord, type EnsAdapter, type HcsAdapter, type HcsMessage, type HcsRecord, type HederaAdapter, type X402Adapter } from "./contracts";

export const STUB_SELF_ACCOUNT = "0.0.5123401";

export type StubPayment = { from: string; to: string; tinybar: number; ts: string; txId: string };

export function createStubs(seed: Agent[] = mockAgents) {
  let n = 0;
  const tx = (kind: string) => `stub-${kind}-${++n}`;
  const records: HcsRecord[] = [];
  const payments: StubPayment[] = [];
  const names = new Map<string, CreditRecord>();

  const append = (msg: HcsMessage) => {
    const sequenceNumber = records.length + 1;
    records.push({ ...msg, sequenceNumber, consensusTimestamp: msg.ts });
    return sequenceNumber;
  };

  for (const a of seed) {
    names.set(a.label, { name: a.name, limit: a.limit, score: a.score, status: a.status, hederaAccount: a.hederaAccount, endpoint: a.endpoint, context: a.context, offer: a.offer, want: a.want });
    if (a.isSelf) continue;
    const stream = a.isTest ? "internal-ledger" : "external-revenue";
    const borrower = { label: a.label, account: a.hederaAccount, team: a.team };
    const ts = "2026-12-05T00:00:00Z";
    append({ v: 1, type: "register", stream, epoch: 1, borrower, reason: a.endpoint, ts });
    if (a.used > 0) append({ v: 1, type: "loan", stream, epoch: 1, borrower, amountTinybar: hbarToTinybar(a.used), feeTinybar: hbarToTinybar(1), invoiceId: `seed-${a.label}`, ts });
  }

  const hcs: HcsAdapter = {
    topicId: () => "stub-topic",
    publish: async (msg) => ({ sequenceNumber: append(msg), txId: tx("hcs") }),
    read: async (since = 0) => records.filter((r) => r.sequenceNumber > since),
  };

  const ens: EnsAdapter = {
    getCredit: async (name) => {
      const r = names.get(name.replace(/\.credit\.x407\.eth$/, ""));
      return r ? { ...r } : null;
    },
    createSubname: async (label, init) => {
      names.set(label, { ...init, name: `${label}.credit.x407.eth` });
      return { txHashes: [tx("ens")] };
    },
    setCredit: async (label, patch) => {
      names.set(label, { ...names.get(label)!, ...patch });
      return { txHash: tx("ens") };
    },
    setListing: async (label, patch) => {
      const r = names.get(label)!;
      names.set(label, { ...r, offer: patch.offer === null ? undefined : (patch.offer ?? r.offer), want: patch.want === null ? undefined : (patch.want ?? r.want) });
      return { txHash: tx("ens") };
    },
    prune: async (label) => {
      names.delete(label);
      return { txHash: tx("ens") };
    },
  };

  const hedera: HederaAdapter = {
    accountId: () => STUB_SELF_ACCOUNT,
    balanceHbar: async () => x407Balance,
    feesPaidHbar: async () => hcsFees,
    transferHbar: async () => ({ txId: tx("transfer") }),
    findPayment: async (q) => payments.find((p) => p.from === q.from && p.to === q.to && p.tinybar >= q.tinybar && p.ts >= q.sinceIso) ?? null,
  };

  const x402: X402Adapter = { pay: async () => ({ txId: tx("x402"), paymentHeader: "stub" }) };

  return { ens, hcs, hedera, x402, records, payments, names };
}
