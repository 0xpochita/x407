import { connection } from "next/server";
import { getSnapshot } from "@/lib/data";
import { getAdapters } from "@/lib/data/adapters";
import { findIn } from "@/lib/data/types";
import { liveAgent } from "@/lib/data/types";

export async function GET(_req: Request, ctx: RouteContext<"/api/agents/[label]">) {
  await connection();
  const { label } = await ctx.params;
  const { agents, mode, selfEndpoints, selfIdentity } = await getSnapshot();
  const agent = findIn(agents, label) ?? findIn(agents, label.replace(/\.credit\.x407\.eth$/, ""));
  // Any ENS name can be checked, not only borrowers registered through x407.
  if (!agent && mode === "live" && label.endsWith(".eth")) {
    const c = await getAdapters().ens.getCredit(label).catch(() => null);
    if (c) return Response.json({ name: c.name, hederaAccount: c.hederaAccount, credit: { limit: c.limit, score: c.score, status: c.status, unit: "HBAR" }, source: mode });
  }
  if (!agent) return Response.json({ error: "not_found", name: label }, { status: 404 });
  return Response.json(liveAgent(agent, mode, selfEndpoints, selfIdentity));
}
