import { connection } from "next/server";
import { epochReport } from "@/lib/circle/report";
import { handle } from "@/lib/data/http";

export async function GET(_req: Request, ctx: RouteContext<"/api/circle/epochs/[epoch]">) {
  await connection();
  const { epoch } = await ctx.params;
  // Multi-Status: every participant carries its own status code.
  return handle(async () => Response.json(await epochReport(epoch), { status: 207 }));
}
