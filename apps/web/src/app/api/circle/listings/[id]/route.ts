import { takedownListing } from "@/lib/circle/board";
import { body, handle } from "@/lib/data/http";

export const maxDuration = 60;

// Body: { signature } of the seller over "x407:takedown:1:<listingId>".
export function DELETE(req: Request, ctx: RouteContext<"/api/circle/listings/[id]">) {
  return handle(async () => takedownListing((await ctx.params).id, await body(req)));
}
