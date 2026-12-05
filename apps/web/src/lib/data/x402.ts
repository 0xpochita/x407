// x402 adapter (workstream B, B3). x407 signs an `exact` HBAR payment for the provider's `payTo` and settles it
// through the Blocky402 facilitator (B2/Q3 verified on testnet: facilitator accepts a payer-signed payload for any payTo).
// Replay protection (N3): each invoiceId is paid once; a repeat returns the stored result and never signs again.
import { x402Client, x402HTTPClient } from "@x402/core/client";
import { ExactHederaScheme } from "@x402/hedera/exact/client";
import { createClientHederaSigner, PrivateKey } from "@x402/hedera";
import type { PaymentRequirements, X402Adapter } from "./contracts";
import { parseKey } from "./hedera";

const NETWORK = "hedera:testnet";
export const facilitatorUrl = () => process.env.X402_FACILITATOR_URL ?? "https://api.testnet.blocky402.com";

export type PaidInvoice = { txId: string; paymentHeader?: string };
/** Persistence hook. Default is in-memory; the engine can pass a durable store so replay survives restarts. */
export interface InvoiceStore {
  get(invoiceId: string): Promise<PaidInvoice | undefined> | PaidInvoice | undefined;
  set(invoiceId: string, v: PaidInvoice): Promise<void> | void;
}
export const memoryInvoiceStore = (): InvoiceStore => {
  const m = new Map<string, PaidInvoice>();
  return { get: (id) => m.get(id), set: (id, v) => void m.set(id, v) };
};

export type X402Options = {
  store?: InvoiceStore;
  /** Reject any single payment above this many tinybar. Default 1 HBAR. */
  maxTinybar?: bigint;
  fetchImpl?: typeof fetch;
};

const normalizeNetwork = (n: string) => (n === "hedera-testnet" ? NETWORK : n);

export function createX402Adapter(opts: X402Options = {}): X402Adapter {
  const store = opts.store ?? memoryInvoiceStore();
  const max = opts.maxTinybar ?? BigInt(100000000);
  const f = opts.fetchImpl ?? fetch;
  const inflight = new Map<string, Promise<PaidInvoice>>();

  async function run(req: PaymentRequirements, invoiceId: string): Promise<PaidInvoice> {
    const network = normalizeNetwork(req.network);
    if (req.scheme !== "exact" || network !== NETWORK) throw new Error(`unsupported payment ${req.scheme}/${req.network}`);
    if (req.asset && req.asset !== "0.0.0") throw new Error("only HBAR (asset 0.0.0) is supported");
    if (!/^\d+$/.test(req.maxAmountRequired)) throw new Error("maxAmountRequired must be integer tinybar");
    const amount = BigInt(req.maxAmountRequired);
    if (amount <= BigInt(0) || amount > max) throw new Error(`amount ${amount} outside (0, ${max}] tinybar`);
    if (!/^0\.0\.\d+$/.test(req.payTo)) throw new Error("payTo must be a Hedera account id");
    if (req.payTo === process.env.HEDERA_ACCOUNT_ID) throw new Error("payTo is the x407 account");

    const base = facilitatorUrl();
    const sup = (await (await f(`${base}/supported`)).json()) as { kinds: { network: string; extra?: { feePayer?: string } }[] };
    const feePayer = sup.kinds.find((k) => k.network === NETWORK)?.extra?.feePayer;
    if (!feePayer) throw new Error("facilitator does not advertise a hedera:testnet fee payer");

    const signer = createClientHederaSigner(process.env.HEDERA_ACCOUNT_ID!, PrivateKey.fromStringECDSA(rawKey()), { network: NETWORK });
    const client = new x402Client()
      .register("hedera:*", new ExactHederaScheme(signer))
      .setSpendControls({ allowedAssets: [{ network: NETWORK, asset: "0.0.0", maxAmountPerPayment: max.toString() }] });
    const http = new x402HTTPClient(client);

    const accepted = { scheme: "exact", network: NETWORK, amount: amount.toString(), asset: "0.0.0", payTo: req.payTo, maxTimeoutSeconds: 120, extra: { feePayer } };
    const required = { x402Version: 2, resource: { url: req.resource ?? `x407:invoice:${invoiceId}`, description: req.description ?? "x407 loan disbursement", mimeType: "application/json" }, accepts: [accepted] };
    const payload = await http.createPaymentPayload(required as never);
    const body = JSON.stringify({ x402Version: 2, paymentPayload: payload, paymentRequirements: accepted });
    const post = async (path: string) => {
      const r = await f(base + path, { method: "POST", headers: { "content-type": "application/json" }, body });
      return { ok: r.ok, json: (await r.json().catch(() => ({}))) as Record<string, unknown> };
    };

    const v = await post("/verify");
    if (!v.ok || v.json.isValid !== true) throw new Error(`facilitator verify failed: ${JSON.stringify(v.json)}`);
    const s = await post("/settle");
    const txId = (s.json.transaction ?? s.json.transactionId) as string | undefined;
    if (!s.ok || s.json.success !== true || !txId) throw new Error(`facilitator settle failed: ${JSON.stringify(s.json)}`);
    const header = http.encodePaymentSignatureHeader(payload) as Record<string, string>;
    return { txId, paymentHeader: header["PAYMENT-SIGNATURE"] };
  }

  return {
    async pay(req, invoiceId) {
      if (!invoiceId) throw new Error("invoiceId required");
      const done = await store.get(invoiceId);
      if (done) return done; // N3: idempotent, never pays twice
      const pending = inflight.get(invoiceId);
      if (pending) return pending;
      const p = run(req, invoiceId)
        .then(async (r) => {
          await store.set(invoiceId, r);
          return r;
        })
        .finally(() => inflight.delete(invoiceId));
      inflight.set(invoiceId, p);
      return p;
    },
  };
}

function rawKey(): string {
  // createClientHederaSigner needs the ECDSA key; parseKey accepts raw hex or DER and returns a PrivateKey.
  return parseKey(process.env.HEDERA_PRIVATE_KEY!).toStringRaw();
}
