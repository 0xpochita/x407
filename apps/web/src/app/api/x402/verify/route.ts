import { body, handle } from "@/lib/data/http";
import { proxyExact, verifyCredit } from "@/lib/data/barter-x402";

export function POST(req: Request) {
  return handle(async () => {
    const data = await body(req);
    const terms = data.paymentRequirements as { scheme?: string } | undefined;
    return terms?.scheme === "exact" ? proxyExact("verify", data) : verifyCredit(data);
  });
}
