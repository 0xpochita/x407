import { body, handle, requireOperator } from "@/lib/data/http";
import { proxyExact, settleCredit } from "@/lib/data/barter-x402";
import { clientKey, facilitatorGuard } from "@/lib/data/facilitator-guard";

export function POST(req: Request) {
  return handle(async () => {
    if (!process.env.OPERATOR_TOKEN) return Response.json({ error: "Operator token is not configured" }, { status: 503 });
    requireOperator(req);
    const key = clientKey(req);
    if (!facilitatorGuard.take(key)) return Response.json({error:"rate_limited"},{status:429});
    try {
      const data = await body(req);
      const terms = data.paymentRequirements as { scheme?: string } | undefined;
      const result = terms?.scheme === "exact" ? await proxyExact("settle", data) : await settleCredit(data);
      const success = result instanceof Response ? result.ok && (await result.clone().json().catch(() => ({}))).success === true : result.success === true;
      facilitatorGuard.result(key, success);
      return result;
    } catch (error) { facilitatorGuard.result(key, false); throw error; }
  });
}
