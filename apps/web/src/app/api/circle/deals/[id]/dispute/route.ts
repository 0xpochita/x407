import { verdict } from "@/lib/circle/board";
import { body, handle } from "@/lib/data/http";

export const maxDuration = 60;

// Body: { signature } of the buyer over "x407:dispute:1:<dealId>".
export function POST(req: Request, ctx: RouteContext<"/api/circle/deals/[id]/dispute">) {
  return handle(async () => verdict("dispute", (await ctx.params).id, await body(req)));
}
