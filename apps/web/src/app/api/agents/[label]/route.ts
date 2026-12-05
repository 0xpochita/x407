import { findAgent, publicAgent } from "@/lib/mock";

export async function GET(_req: Request, ctx: RouteContext<"/api/agents/[label]">) {
  const { label } = await ctx.params;
  const agent = findAgent(label) ?? findAgent(label.replace(/\.credit\.x407\.eth$/, ""));
  if (!agent) return Response.json({ error: "not_found", name: label }, { status: 404 });
  return Response.json(publicAgent(agent));
}
