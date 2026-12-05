import { handle } from "@/lib/data/http";
import { brokerCall } from "@/lib/broker/broker";

// Sandbox start + upstream call + voucher registration + HCS publish.
export const maxDuration = 60;

// BF8 class C: pay per call with an x407-credit voucher (x402 v2 headers). Without PAYMENT-SIGNATURE the
// answer is 402 with the requirements. The provider's secret is used only inside an isolated sandbox.
async function call(req: Request, ctx: RouteContext<"/api/broker/grants/[grantId]/proxy/[...path]">) {
  const { grantId, path } = await ctx.params;
  return handle(() => brokerCall(req, Number(grantId), path));
}
export const GET = call;
export const POST = call;
