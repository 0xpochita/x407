import { releaseCodeKey } from "@/lib/circle/board";
import { body, handle } from "@/lib/data/http";

export const maxDuration = 60;

// Body: buyer voucher payment ({ paymentPayload } or { circle, voucher, signature }).
export function POST(req: Request, ctx: RouteContext<"/api/circle/deals/[id]/release">) {
  return handle(async () => releaseCodeKey((await ctx.params).id, await body(req)));
}
