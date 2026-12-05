// Single place that decides which adapters the app talks to.
import type { EnsAdapter, HcsAdapter, HederaAdapter, LlmAdapter, X402Adapter } from "./contracts";
import { createEnsAdapter } from "./ens";
import { createHcsAdapter } from "./hcs";
import { createHederaAdapter } from "./hedera";
import { createLlmAdapter } from "./llm";
import { buyInput, createX402Adapter, type InvoiceStore, type PaidInvoice } from "./x402";
import { hbarToTinybar } from "./contracts";
import { MAX_PRINCIPAL } from "../mock";
import { createStubs } from "./stubs";

export type Adapters = { ens: EnsAdapter; hcs: HcsAdapter; hedera: HederaAdapter; x402: X402Adapter; llm?: LlmAdapter; buyQuote?: BuyQuote };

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
function live(): Adapters {
  const hcs = createHcsAdapter();
  return {
    ens: createEnsAdapter(),
    hcs,
    hedera: createHederaAdapter(),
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
