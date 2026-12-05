import { handover } from "@/lib/circle/board";
import { body, handle } from "@/lib/data/http";

export const maxDuration = 60;

// Body: { evidence, sellerSignature, buyerSignature }, both over "x407:handover:1:<dealId>:<keccak256(evidence)>".
export function POST(req: Request, ctx: RouteContext<"/api/circle/deals/[id]/handover">) {
  return handle(async () => handover((await ctx.params).id, await body(req)));
}
