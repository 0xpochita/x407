import { verdict } from "@/lib/circle/board";
import { body, handle } from "@/lib/data/http";

export const maxDuration = 60;

// Body: { signature } of the buyer over "x407:confirm:1:<dealId>".
export function POST(req: Request, ctx: RouteContext<"/api/circle/deals/[id]/confirm">) {
  return handle(async () => verdict("confirm", (await ctx.params).id, await body(req)));
}
