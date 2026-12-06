// Single place that decides which adapters the app talks to.
import type { EnsAdapter, HcsAdapter, HederaAdapter, LlmAdapter, PaymentRequirements, X402Adapter } from "./contracts";
import { createEnsAdapter } from "./ens";
import { createHcsAdapter } from "./hcs";
import { createHederaAdapter, mirror, toMirrorTxId } from "./hedera";
import { createLlmAdapter } from "./llm";
import { buyInput, createX402Adapter, type InvoiceStore, type PaidInvoice } from "./x402";
import { hbarToTinybar } from "./contracts";
import { MAX_PRINCIPAL } from "../mock";
import { invalidateSnapshot } from "./snapshot-cache";
import { createStubs } from "./stubs";

/** F2.5: sign only, the provider settles. The transaction id is fixed at signing time. */
export type X402 = X402Adapter & { signPayment?: (req: PaymentRequirements, invoiceId: string) => Promise<{ txId: string; paymentHeader?: string }> };
export type TxStatus = "success" | "failed" | "missing";

export type Adapters = { ens: EnsAdapter; hcs: HcsAdapter; hedera: HederaAdapter; x402: X402; txStatus?: (txId: string) => Promise<TxStatus>; llm?: LlmAdapter; buyQuote?: BuyQuote };

export type PurchasedQuote = { payTo: string; tinybar: number; txId: string; data: unknown };
/** x407 buys a market quote over x402 (F8.1). */
export type BuyQuote = (invoiceId: string) => Promise<PurchasedQuote>;

const QUOTE_URL = "https://oracle7-production.up.railway.app/quote/HBAR-USD";

export const dataMode = (): "mock" | "live" => (process.env.X407_DATA === "live" ? "live" : "mock");

let cached: Adapters | null = null;

// A repeated invoice is answered from the HCS loan log, so replay protection survives restarts (N3).
function hcsInvoiceStore(hcs: HcsAdapter): InvoiceStore {
  const memory = new Map<string, PaidInvoice>();
  return {
    async get(id) {
      const hit = memory.get(id);
      if (hit) return hit;
      const loan = (await hcs.read()).find((r) => r.type === "loan" && r.invoiceId === id && r.txId);
      return loan && { txId: loan.txId! };
    },
    set: (id, v) => void memory.set(id, v),
  };
}

// Live mode never falls back to stubs: a missing setting is an error, not fake data.
/** A write changes what the console shows: drop the cached snapshot once it ran, whether it worked or not. */
function afterWrite<A extends unknown[], R>(fn: (...args: A) => Promise<R>): (...args: A) => Promise<R> {
  return async (...args) => {
    try {
      return await fn(...args);
    } finally {
      invalidateSnapshot();
    }
  };
}

function live(): Adapters {
  const hcs = createHcsAdapter();
  const ens = createEnsAdapter();
  const hedera = createHederaAdapter();
  return {
    ens: {
      ...ens,
      createSubname: afterWrite(ens.createSubname.bind(ens)),
      setCredit: afterWrite(ens.setCredit.bind(ens)),
      setListing: afterWrite(ens.setListing.bind(ens)),
      prune: afterWrite(ens.prune.bind(ens)),
    },
    hcs: { ...hcs, publish: afterWrite(hcs.publish.bind(hcs)) },
    hedera: { ...hedera, transferHbar: afterWrite(hedera.transferHbar.bind(hedera)) },
    txStatus: async (txId) => {
      const found = await mirror<{ transactions: { result: string }[] }>(`/api/v1/transactions/${toMirrorTxId(txId)}`);
      if (!found?.transactions.length) return "missing";
      return found.transactions.some((t) => t.result === "SUCCESS") ? "success" : "failed";
    },
    buyQuote: (invoiceId) => buyInput(process.env.X407_QUOTE_URL || QUOTE_URL, invoiceId),
    // The adapter defaults to 1 HBAR per payment; the credit rules allow up to the principal cap.
    x402: createX402Adapter({ store: hcsInvoiceStore(hcs), maxTinybar: BigInt(hbarToTinybar(MAX_PRINCIPAL)) }),
  };
}

export function getAdapters(): Adapters {
  // The credit officer falls back to its own rule when LLM_API_KEY is unset.
  cached ??= { ...(dataMode() === "live" ? live() : createStubs()), llm: createLlmAdapter() };
  return cached;
}
