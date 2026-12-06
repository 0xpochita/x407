import { markDelivered } from "@/lib/circle/board";
import { body, handle } from "@/lib/data/http";

export const maxDuration = 60;

// Body: { evidence, signature } of the seller over "x407:delivered:1:<dealId>:<keccak256(evidence)>".
export function POST(req: Request, ctx: RouteContext<"/api/circle/deals/[id]/delivered">) {
  return handle(async () => markDelivered((await ctx.params).id, await body(req)));
}
