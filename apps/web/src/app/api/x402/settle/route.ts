import { body, handle, requireOperator } from "@/lib/data/http";
import { proxyExact, settleCredit } from "@/lib/data/barter-x402";

export function POST(req: Request) {
  return handle(async () => {
    if (!process.env.OPERATOR_TOKEN) return Response.json({ error: "Operator token is not configured" }, { status: 503 });
    requireOperator(req);
    const data = await body(req);
    const terms = data.paymentRequirements as { scheme?: string } | undefined;
    return terms?.scheme === "exact" ? proxyExact("settle", data) : settleCredit(data);
  });
}
