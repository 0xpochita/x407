import { timingSafeEqual } from "node:crypto";

// Demo provider behind a single API key (stands in for a third-party API in the class C broker demo).
export async function GET(req: Request, ctx: RouteContext<"/api/demo/upstream/[...path]">) {
  const key = process.env.DEMO_UPSTREAM_KEY ?? "";
  const given = req.headers.get("x-api-key") ?? "";
  if (!key || given.length !== key.length || !timingSafeEqual(Buffer.from(given), Buffer.from(key))) return Response.json({ error: "invalid api key" }, { status: 401 });
  const { path } = await ctx.params;
  const hour = Math.floor(Date.now() / 3_600_000);
  const points = Array.from({ length: 6 }, (_, i) => ({ hour: hour - 5 + i, volatility: Math.round((0.3 + 0.1 * Math.sin(hour - 5 + i)) * 1000) / 1000 }));
  return Response.json({ source: "x407 demo provider", resource: "/" + path.join("/"), series: "HBAR-USD hourly volatility", points });
}
