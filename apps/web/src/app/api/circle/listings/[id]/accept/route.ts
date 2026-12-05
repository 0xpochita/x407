import { acceptListing } from "@/lib/circle/board";
import { body, handle } from "@/lib/data/http";

export const maxDuration = 60;

// Body: { buyer, signature } where signature is personal_sign of "x407:accept:1:<listingId>:<buyer in lower case>".
export function POST(req: Request, ctx: RouteContext<"/api/circle/listings/[id]/accept">) {
  return handle(async () => acceptListing((await ctx.params).id, await body(req)));
}
