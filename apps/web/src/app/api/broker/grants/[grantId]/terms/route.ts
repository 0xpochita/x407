import { handle } from "@/lib/data/http";
import { loadGrants, publicTerms, termsHash } from "@/lib/broker/broker";
import { EngineError } from "@/lib/data/engine";

// Public terms of a class C grant and the hash the grantor registers in the AccessGrantRegistry.
export async function GET(_req: Request, ctx: RouteContext<"/api/broker/grants/[grantId]/terms">) {
  const { grantId } = await ctx.params;
  return handle(async () => {
    const grant = loadGrants().find((g) => g.grantId === Number(grantId));
    if (!grant) throw new EngineError("Unknown grant", 404);
    return { terms: publicTerms(grant), termsHash: termsHash(grant), registry: process.env.X407_GRANT_REGISTRY ?? null };
  });
}
