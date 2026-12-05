// x402 adapter (workstream B, B3). x407 signs an `exact` HBAR payment for the provider's `payTo` and settles it
// through the Blocky402 facilitator (B2/Q3 verified on testnet: facilitator accepts a payer-signed payload for any payTo).
// Replay protection (N3): each invoiceId is paid once; a repeat returns the stored result and never signs again.
import { x402Client, x402HTTPClient } from "@x402/core/client";
import { decodePaymentRequiredHeader } from "@x402/core/http";
import { ExactHederaScheme } from "@x402/hedera/exact/client";
import { createClientHederaSigner, PrivateKey, Transaction } from "@x402/hedera";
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

export type X402SignOptions = { /** false = sign only: the provider settles (F2.5). Default true (reseller/test). */ settle?: boolean };
export type X402Signer = {
  pay(req: PaymentRequirements, invoiceId: string, o?: X402SignOptions): Promise<PaidInvoice>;
  /** Sign an x402 `exact` HBAR payment for req.payTo WITHOUT calling the facilitator. Returns the header and the deterministic txId. */
  signPayment(req: PaymentRequirements, invoiceId: string): Promise<PaidInvoice>;
};

export function createX402Adapter(opts: X402Options = {}): X402Signer {
  const store = opts.store ?? memoryInvoiceStore();
  const max = opts.maxTinybar ?? BigInt(100000000);
  const f = opts.fetchImpl ?? fetch;
  const inflight = new Map<string, Promise<PaidInvoice>>();

  async function run(req: PaymentRequirements, invoiceId: string, settle: boolean): Promise<PaidInvoice> {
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
    const header = http.encodePaymentSignatureHeader(payload) as Record<string, string>;
    const paymentHeader = header["PAYMENT-SIGNATURE"];
    // The Hedera transaction id is fixed at signing time, so it is known before anyone settles.
    const b64 = (payload.payload as { transaction: string }).transaction;
    const signedTxId = Transaction.fromBytes(Buffer.from(b64, "base64")).transactionId!.toString();
    if (!settle) return { txId: signedTxId, paymentHeader };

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
    return { txId, paymentHeader };
  }

  return {
    async pay(req: PaymentRequirements, invoiceId: string, o?: X402SignOptions) {
      const settle = o?.settle ?? true;
      if (!invoiceId) throw new Error("invoiceId required");
      const done = await store.get(invoiceId);
      if (done) return done; // N3: idempotent, never pays twice
      const pending = inflight.get(invoiceId);
      if (pending) return pending;
      const p = run(req, invoiceId, settle)
        .then(async (r) => {
          await store.set(invoiceId, r);
          return r;
        })
        .finally(() => inflight.delete(invoiceId));
      inflight.set(invoiceId, p);
      return p;
    },
    signPayment(req: PaymentRequirements, invoiceId: string) {
      return this.pay(req, invoiceId, { settle: false });
    },
  };
}

function rawKey(): string {
  // createClientHederaSigner needs the ECDSA key; parseKey accepts raw hex or DER and returns a PrivateKey.
  return parseKey(process.env.HEDERA_PRIVATE_KEY!).toStringRaw();
}

// ---- B7 / G3: x407 buys one input from a third-party x402 service (x407 is the HTTP client and the payer) ----

export type PurchasedInput = {
  url: string;
  payTo: string;
  tinybar: number;
  /** Settlement tx id in SDK format (from the provider's PAYMENT-RESPONSE). */
  txId: string;
  /** Parsed JSON body returned by the service (or text when not JSON). */
  data: unknown;
};

/** Pays an HTTP 402 resource (HBAR, exact, hedera:testnet) and returns its body. Each invoiceId is bought once (N3). */
export async function buyInput(
  url: string,
  invoiceId: string,
  opts: { store?: InvoiceStore; maxTinybar?: bigint; fetchImpl?: typeof fetch } = {},
): Promise<PurchasedInput> {
  const f = opts.fetchImpl ?? fetch;
  const max = opts.maxTinybar ?? BigInt(10000000); // 0.1 HBAR default cap for inputs
  const first = await f(url, { cache: "no-store" });
  if (first.status !== 402) throw new Error(`expected 402, got ${first.status}`);
  const header = first.headers.get("payment-required");
  if (!header) throw new Error("402 without PAYMENT-REQUIRED header");
  const required = decodePaymentRequiredHeader(header);
  const pick = required.accepts.find((a) => a.scheme === "exact" && a.network === NETWORK && a.asset === "0.0.0");
  if (!pick) throw new Error("service does not accept HBAR on hedera:testnet");
  if (BigInt(pick.amount) > max) throw new Error(`price ${pick.amount} tinybar exceeds cap ${max}`);
  if (pick.payTo === process.env.HEDERA_ACCOUNT_ID) throw new Error("payTo is the x407 account");

  const store = opts.store;
  const prior = store ? await store.get(invoiceId) : undefined;
  if (prior) throw new Error(`invoice ${invoiceId} already paid (${prior.txId})`);

  const signer = createClientHederaSigner(process.env.HEDERA_ACCOUNT_ID!, PrivateKey.fromStringECDSA(rawKey()), { network: NETWORK });
  const client = new x402Client()
    .register("hedera:*", new ExactHederaScheme(signer))
    .setSpendControls({ allowedAssets: [{ network: NETWORK, asset: "0.0.0", maxAmountPerPayment: max.toString() }] });
  const http = new x402HTTPClient(client);
  const payload = await http.createPaymentPayload({ ...required, accepts: [pick] });
  const res = await f(url, { headers: http.encodePaymentSignatureHeader(payload) as Record<string, string>, cache: "no-store" });
  if (!res.ok) throw new Error(`paid request failed: ${res.status} ${(await res.text()).slice(0, 200)}`);
  const settle = http.getPaymentSettleResponse((n) => res.headers.get(n)) as { success?: boolean; transaction?: string; transactionId?: string };
  const txId = settle.transaction ?? settle.transactionId;
  if (!settle.success || !txId) throw new Error("no successful settlement in PAYMENT-RESPONSE");
  const text = await res.text();
  let data: unknown = text;
  try { data = JSON.parse(text); } catch { /* keep text */ }
  if (store) await store.set(invoiceId, { txId });
  return { url, payTo: pick.payTo, tinybar: Number(pick.amount), txId, data };
}

// Compile-time guarantee: the signer is still a valid X402Adapter (contracts.ts).
export const _asAdapter: X402Adapter = {} as X402Signer;
