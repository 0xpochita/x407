// Demo x402 provider (team-owned): sends a real 402 and settles through Blocky402. Server only.
// Honest-claim note: this provider belongs to the x407 team, so payments to it belong in the internal-ledger stream.
import { facilitatorUrl } from "./x402";

const NETWORK = "hedera:testnet";
export const DEMO_PROVIDER_ACCOUNT = () => process.env.DEMO_PROVIDER_ACCOUNT ?? "0.0.11747708";
export const DEMO_PRICE_TINYBAR = () => process.env.DEMO_PROVIDER_PRICE_TINYBAR ?? "10000000"; // 0.1 HBAR

export type Accepted = { scheme: string; network: string; amount: string; asset: string; payTo: string; maxTimeoutSeconds: number; extra: { feePayer: string } };

export async function buildRequirements(resourceUrl: string, f: typeof fetch = fetch) {
  const sup = (await (await f(`${facilitatorUrl()}/supported`, { cache: "no-store" })).json()) as { kinds: { network: string; extra?: { feePayer?: string } }[] };
  const feePayer = sup.kinds.find((k) => k.network === NETWORK)?.extra?.feePayer;
  if (!feePayer) throw new Error("facilitator has no hedera:testnet fee payer");
  const accepted: Accepted = { scheme: "exact", network: NETWORK, amount: DEMO_PRICE_TINYBAR(), asset: "0.0.0", payTo: DEMO_PROVIDER_ACCOUNT(), maxTimeoutSeconds: 120, extra: { feePayer } };
  const description = "x407 demo provider: text summary (team-owned, internal-ledger)";
  const required = { x402Version: 2, error: "Payment required", resource: { url: resourceUrl, description, mimeType: "application/json" }, accepts: [accepted] };
  // v1-style mirror of the same terms for clients that read maxAmountRequired (contracts.ts PaymentRequirements)
  const legacy = { scheme: accepted.scheme, network: "hedera-testnet", maxAmountRequired: accepted.amount, payTo: accepted.payTo, asset: accepted.asset, resource: resourceUrl, description };
  return { accepted, required, legacy };
}

export const b64json = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64");
export const fromB64json = (s: string) => JSON.parse(Buffer.from(s, "base64").toString("utf8"));

/** Deterministic "service": the key terms of the posted text. An LLM can replace this when LLM_API_KEY is wired. */
export function summarize(text: string): { summary: string; words: number; mode: "deterministic" } {
  const clean = text.replace(/\s+/g, " ").trim();
  const words = clean ? clean.split(" ").length : 0;
  const first = clean.split(/(?<=[.!?])\s/)[0] ?? "";
  return { summary: first.slice(0, 240) || "(empty input)", words, mode: "deterministic" };
}

export type SettleResult = { ok: true; txId: string; payer?: string } | { ok: false; status: number; reason: string };

/** Verify then settle a payment payload against OUR terms (never trust the payer's `accepted`). */
export async function verifyAndSettle(paymentHeader: string, accepted: Accepted, resourceUrl: string, f: typeof fetch = fetch): Promise<SettleResult> {
  let payload: { accepted?: Partial<Accepted> };
  try { payload = fromB64json(paymentHeader); } catch { return { ok: false, status: 400, reason: "payment header is not base64 JSON" }; }
  const a = payload.accepted;
  if (!a || a.payTo !== accepted.payTo || a.amount !== accepted.amount || a.network !== accepted.network || a.asset !== accepted.asset) {
    return { ok: false, status: 402, reason: "payment does not match required terms" };
  }
  const body = JSON.stringify({ x402Version: 2, paymentPayload: payload, paymentRequirements: accepted });
  void resourceUrl;
  const post = async (p: string) => {
    const r = await f(facilitatorUrl() + p, { method: "POST", headers: { "content-type": "application/json" }, body, cache: "no-store" });
    return { ok: r.ok, json: (await r.json().catch(() => ({}))) as Record<string, unknown> };
  };
  const v = await post("/verify");
  if (!v.ok || v.json.isValid !== true) return { ok: false, status: 402, reason: `verify failed: ${String(v.json.invalidReason ?? v.json.error ?? "invalid")}` };
  const s = await post("/settle");
  const txId = (s.json.transaction ?? s.json.transactionId) as string | undefined;
  if (!s.ok || s.json.success !== true || !txId) return { ok: false, status: 402, reason: `settle failed: ${String(s.json.errorReason ?? s.json.error ?? "unknown")}` };
  return { ok: true, txId, payer: s.json.payer as string | undefined };
}
