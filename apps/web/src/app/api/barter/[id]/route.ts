import { connection } from "next/server";
import { getEngine } from "@/lib/data";
import { EngineError } from "@/lib/data/engine";
import { handle } from "@/lib/data/http";

export async function GET(_req: Request, ctx: RouteContext<"/api/barter/[id]">) {
  await connection();
  const { id } = await ctx.params;
  return handle(async () => {
    const r = (await getEngine().read()).find((x) => String(x.sequenceNumber) === id && x.type.startsWith("barter-"));
    if (!r) throw new EngineError("Unknown barter", 404);
    // No scheduled transaction is created yet (F13.4), so there is no scheduleId to sign.
    return { id, status: r.type.slice("barter-".length), parties: r.reason, scheduleId: r.scheduleId ?? null };
  });
}
