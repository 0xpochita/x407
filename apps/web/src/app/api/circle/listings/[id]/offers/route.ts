import { connection } from "next/server";
import { addCounter, counterList } from "@/lib/circle/board";
import { body, handle } from "@/lib/data/http";

export const maxDuration = 60;

export async function GET(_req: Request, ctx: RouteContext<"/api/circle/listings/[id]/offers">) {
  await connection();
  return handle(async () => counterList((await ctx.params).id));
}

// Counter-offer. Body: { buyer, value, amount, schedule, expiresAt, signature }.
export function POST(req: Request, ctx: RouteContext<"/api/circle/listings/[id]/offers">) {
  return handle(async () => addCounter((await ctx.params).id, await body(req)));
}
