import { agreeCounter } from "@/lib/circle/board";
import { body, handle } from "@/lib/data/http";

export const maxDuration = 60;

// The seller agrees to a counter-offer. Body: { offer, signature } over "x407:agree:1:<offer>".
export function POST(req: Request, ctx: RouteContext<"/api/circle/listings/[id]/agree">) {
  return handle(async () => agreeCounter((await ctx.params).id, await body(req)));
}
