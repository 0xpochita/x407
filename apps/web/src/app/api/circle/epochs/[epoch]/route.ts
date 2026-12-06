import { connection } from "next/server";
import { epochReport } from "@/lib/circle/read";
import { handleRead } from "@/lib/data/http";

export async function GET(_req: Request, ctx: RouteContext<"/api/circle/epochs/[epoch]">) {
  await connection();
  const { epoch } = await ctx.params;
  // Multi-Status: each participant carries its own code.
  return handleRead(async () => Response.json(await epochReport(epoch), { status: 207 }));
}
