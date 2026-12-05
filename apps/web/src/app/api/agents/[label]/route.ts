import { connection } from "next/server";
import { getSnapshot } from "@/lib/data";
import { findIn } from "@/lib/data/types";
import { publicAgent } from "@/lib/mock";

export async function GET(_req: Request, ctx: RouteContext<"/api/agents/[label]">) {
  await connection();
  const { label } = await ctx.params;
  const { agents, mode } = await getSnapshot();
  const agent = findIn(agents, label) ?? findIn(agents, label.replace(/\.credit\.x407\.eth$/, ""));
  if (!agent) return Response.json({ error: "not_found", name: label }, { status: 404 });
  return Response.json({ ...publicAgent(agent), source: mode });
}
