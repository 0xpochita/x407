import { body, handle } from "@/lib/data/http";
import { proxyExact, verifyCredit } from "@/lib/data/barter-x402";
import { clientKey, facilitatorGuard } from "@/lib/data/facilitator-guard";

export function POST(req: Request) {
  return handle(async () => {
    if (!facilitatorGuard.take(clientKey(req),Date.now(),false)) return Response.json({error:"rate_limited"},{status:429});
    const data = await body(req);
    const terms = data.paymentRequirements as { scheme?: string } | undefined;
    return terms?.scheme === "exact" ? proxyExact("verify", data) : verifyCredit(data);
  });
}
