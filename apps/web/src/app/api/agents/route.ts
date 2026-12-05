import { connection } from "next/server";
import { getSnapshot } from "@/lib/data";
import { liveAgent } from "@/lib/data/types";

export async function GET() {
  await connection();
  const { agents, mode, selfEndpoints, selfIdentity } = await getSnapshot();
  return Response.json(agents.map((a) => liveAgent(a, mode, selfEndpoints, selfIdentity)));
}
