import { createPublicClient, http } from "viem";
import { sepolia } from "viem/chains";
import { normalize } from "viem/ens";

export type PaymentRequirements = { scheme: string; network: string; maxAmountRequired: string; payTo: string; asset?: string; resource?: string; description?: string; extra?: Record<string, unknown> };
export type PaymentRequired = { invoiceId: string; accepts: PaymentRequirements[] };
export type Credit = { limit: number; score: number; status: "active" | "defaulted"; hederaAccount: string };
export type Listing = { kind: "service" | "hts-ft" | "hts-nft"; title: string; token?: string; amount?: number; priceHbar?: number; endpoint?: string };
const parent = "credit.x407.eth";

function endpoint(baseUrl: string, path: string) {
  const u = new URL(baseUrl);
  if (u.protocol !== "https:" && !(u.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname))) throw new Error("baseUrl must use HTTPS or localhost");
  return new URL(path, u).toString();
}
function labelName(value: string) { return normalize(value.includes(".") ? value : `${value}.${parent}`); }
function client(rpcUrl: string) { if (!rpcUrl) throw new Error("rpcUrl is required"); return createPublicClient({ chain: sepolia, transport: http(rpcUrl) }); }
function validRequirement(req: PaymentRequirements) {
  return req?.scheme === "exact" && ["hedera-testnet", "hedera:testnet"].includes(req.network) && /^0\.0\.\d+$/.test(req.payTo) && /^\d+$/.test(req.maxAmountRequired) && BigInt(req.maxAmountRequired) > 0n && (!req.asset || req.asset === "0.0.0");
}

/** Parse a provider's 402 response. The invoice ID must be stable across retries. */
// STATUS SDK-402: SELESAI | unit LOLOS | E2E LOLOS 2026-12-05 (0.0.7162784@1796487119.337496934)
export async function parsePaymentRequired(response: Response, options?: { invoiceId?: string }): Promise<PaymentRequired> {
  if (response.status !== 402) throw new Error(`Expected 402, got ${response.status}`);
  let data: Record<string, unknown>;
  const header = response.headers.get("payment-required");
  if (header) {
    try { data = JSON.parse(Buffer.from(header, "base64").toString("utf8")); }
    catch { throw new Error("Invalid PAYMENT-REQUIRED header"); }
  } else data = await response.json() as Record<string, unknown>;
  const id = response.headers.get("x-invoice-id") ?? data.invoiceId ?? options?.invoiceId;
  const accepts = data.accepts ?? data.paymentRequirements;
  if (typeof id !== "string" || !id.trim() || id.length > 128 || !Array.isArray(accepts)) throw new Error("402 requires invoiceId and accepts");
  const normalized = accepts.map((v) => {
    const r = v as PaymentRequirements & { amount?: string };
    const resource = data.resource as { url?: unknown; description?: unknown } | undefined;
    return { ...r, maxAmountRequired: r.maxAmountRequired ?? r.amount, ...(r.resource ? {} : typeof resource?.url === "string" ? { resource: resource.url } : {}), ...(r.description ? {} : typeof resource?.description === "string" ? { description: resource.description } : {}) };
  }).filter(validRequirement);
  if (normalized.length !== 1) throw new Error("402 must have exactly one supported Hedera HBAR option");
  return { invoiceId: id, accepts: normalized };
}

/** The retry callback must only send the header to the original provider, once. */
export async function requestCredit({ baseUrl, label, borrowerKey, paymentRequired, retry }: { baseUrl: string; label: string; borrowerKey: string; paymentRequired: PaymentRequired; retry: (headers: Record<string, string>) => Promise<Response> }) {
  if (!label || !borrowerKey || !paymentRequired.invoiceId || paymentRequired.invoiceId.length > 128 || paymentRequired.accepts.length !== 1 || !validRequirement(paymentRequired.accepts[0])) throw new Error("Invalid request or payment requirements");
  const response = await fetch(endpoint(baseUrl, "/api/credit/pay"), { method: "POST", redirect: "error", headers: { "content-type": "application/json", "x-borrower-key": borrowerKey }, body: JSON.stringify({ borrower: label, invoiceId: paymentRequired.invoiceId, paymentRequirements: paymentRequired.accepts[0] }) });
  const result = await response.json() as { ok?: boolean; reason?: string; error?: string; txId?: string; paymentHeader?: string };
  if (!response.ok || result.ok !== true) throw new Error(`Credit denied or payment uncertain: ${result.reason ?? result.error ?? response.status}; check ledger before retrying`);
  if (!result.paymentHeader) throw new Error(`Payment header unavailable; transaction ${result.txId ?? "unknown"}; do not pay again`);
  return { txId: result.txId, response: await retry({ "PAYMENT-SIGNATURE": result.paymentHeader }) };
}

export async function checkCredit(name: string, { rpcUrl }: { rpcUrl: string }): Promise<Credit | null> {
  const c = client(rpcUrl), n = labelName(name);
  const [limit, score, status, account] = await Promise.all(["credit.limit", "credit.score", "credit.status", "hedera.account"].map((key) => c.getEnsText({ name: n, key, strict: true })));
  if (limit == null || score == null || !["active", "defaulted"].includes(status ?? "") || !account || !/^0\.0\.\d+$/.test(account)) return null;
  const l = Number(limit), s = Number(score);
  if (!Number.isFinite(l) || l < 0 || !Number.isInteger(s) || s < 0 || s > 100) return null;
  return { limit: status === "defaulted" ? 0 : l, score: s, status: status as Credit["status"], hederaAccount: account };
}

export async function findOffers(query: string, { rpcUrl, labels }: { rpcUrl: string; labels: string[] }) {
  const c = client(rpcUrl), q = query.trim().toLocaleLowerCase();
  const rows = await Promise.all(labels.map(async (label) => {
    const name = labelName(label);
    const [offer, want] = await Promise.all(["x407.offer", "x407.want"].map((key) => c.getEnsText({ name, key, strict: true })));
    const parse = (value: string | null): Listing | null => {
      if (!value) return null;
      try { const v = JSON.parse(value) as Listing; return v && ["service", "hts-ft", "hts-nft"].includes(v.kind) && typeof v.title === "string" && v.title.trim() ? v : null; } catch { return null; }
    };
    return { name, offer: parse(offer), want: parse(want) };
  }));
  return rows.filter((r) => [r.offer, r.want].some((v) => v && (!q || `${v.title} ${v.kind} ${v.token ?? ""}`.toLocaleLowerCase().includes(q))));
}

/** Paying is irreversible. Set an independent expected recipient and amount cap. */
export async function payBill({ baseUrl, label, payer }: { baseUrl: string; label: string; payer: { accountId: string; privateKey: string; keyType: "ECDSA" | "ED25519"; expectedPayTo: string; maxTinybar: bigint } }) {
  const url = endpoint(baseUrl, `/api/credit/bill/${encodeURIComponent(label)}`);
  const bill = await fetch(url, { redirect: "error" });
  if (bill.status === 200) return { paid: false as const, bill: await bill.json() };
  if (bill.status !== 402) throw new Error(`Bill request failed (${bill.status})`);
  const data = await bill.json() as { accepts?: PaymentRequirements[] };
  if (!Array.isArray(data.accepts) || data.accepts.length !== 1 || !validRequirement(data.accepts[0])) throw new Error("Invalid bill requirements");
  const req = data.accepts[0];
  const amount = BigInt(req.maxAmountRequired);
  if (req.payTo !== payer.expectedPayTo || amount > payer.maxTinybar || !/^0\.0\.\d+$/.test(payer.accountId) || payer.accountId === req.payTo) throw new Error("Bill recipient or amount not authorized by payer");
  const { Client, PrivateKey, Hbar, TransferTransaction } = await import("@hiero-ledger/sdk");
  const key = payer.keyType === "ED25519" ? PrivateKey.fromStringED25519(payer.privateKey) : PrivateKey.fromStringECDSA(payer.privateKey);
  const c = Client.forTestnet().setOperator(payer.accountId, key);
  let txId: string | undefined;
  try {
    const hbar = Hbar.fromTinybars(amount.toString());
    const result = await new TransferTransaction().addHbarTransfer(payer.accountId, hbar.negated()).addHbarTransfer(req.payTo, hbar).execute(c);
    txId = result.transactionId.toString();
    const receipt = await result.getReceipt(c);
    if (receipt.status.toString() !== "SUCCESS") throw new Error(`receipt ${receipt.status}`);
  } catch (error) { throw new Error(`Transfer failed or uncertain (txId ${txId ?? "unknown"}); check ledger before retrying`, { cause: error }); }
  finally { c.close(); }
  let settled: Response;
  // STATUS SDK-SETTLE: DIPERBAIKI 2026-12-05 | unit LOLOS (index.test.ts) | E2E BELUM
  try { settled = await verifyBill(baseUrl, label); }
  catch (error) { throw new Error(`Transfer ${txId} succeeded; settlement verification failed; retry verification, not payment`, { cause: error }); }
  if (!settled.ok) throw new Error(`Transfer ${txId} succeeded; settlement verification failed (${settled.status}); retry verification, not payment`);
  return { paid: true as const, txId, settlement: await settled.json() };
}

/** Retry verification only for 409 while mirror-node data propagates; never resend payment. */
export async function verifyBill(baseUrl: string, label: string, delayMs = 2000): Promise<Response> {
  const url = endpoint(baseUrl, `/api/credit/bill/${encodeURIComponent(label)}`);
  let response = await fetch(url, { method: "POST", redirect: "error" });
  for (let n = 0; response.status === 409 && n < 4; n++) {
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    response = await fetch(url, { method: "POST", redirect: "error" });
  }
  return response;
}
