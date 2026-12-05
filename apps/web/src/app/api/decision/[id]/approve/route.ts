import { getEngine } from "@/lib/data";
import { body, handle, requireOperator } from "@/lib/data/http";

// ENS writes wait for Sepolia confirmations.
export const maxDuration = 60;

// Body: { approve?: boolean } (default true).
export async function POST(req: Request, ctx: RouteContext<"/api/decision/[id]/approve">) {
  const { id } = await ctx.params;
  return handle(async () => {
    requireOperator(req);
    return getEngine().approveDecision(id, (await body(req)).approve !== false);
  });
}
