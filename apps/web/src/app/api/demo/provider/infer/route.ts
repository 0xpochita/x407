import { connection } from "next/server";
import { b64json, buildRequirements, summarize, verifyAndSettle } from "@/lib/data/demo-provider";

async function handle(req: Request) {
  await connection();
  const url = new URL(req.url);
  const resource = `${url.origin}${url.pathname}`;
  const { accepted, required, legacy } = await buildRequirements(resource);
  const paid = req.headers.get("payment-signature") ?? req.headers.get("x-payment");
  if (!paid) {
    return Response.json({ ...required, paymentRequirements: [legacy] }, { status: 402, headers: { "PAYMENT-REQUIRED": b64json(required), "Cache-Control": "no-store" } });
  }
  const res = await verifyAndSettle(paid, accepted, resource);
  if (!res.ok) return Response.json({ ...required, error: res.reason }, { status: res.status, headers: { "PAYMENT-REQUIRED": b64json(required) } });
  let text = url.searchParams.get("text") ?? "";
  if (!text && req.method === "POST") {
    const b = (await req.json().catch(() => ({}))) as { text?: string };
    text = String(b.text ?? "");
  }
  const settle = b64json({ success: true, transaction: res.txId, network: accepted.network, payer: res.payer });
  return Response.json({ result: summarize(text), provider: accepted.payTo, txId: res.txId }, { headers: { "PAYMENT-RESPONSE": settle, "X-PAYMENT-RESPONSE": settle, "Cache-Control": "no-store" } });
}

export const GET = handle;
export const POST = handle;
