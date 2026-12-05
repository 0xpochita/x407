import { connection } from "next/server";
import { getSnapshot } from "@/lib/data";
import { publicAgent } from "@/lib/mock";

export async function GET() {
  await connection();
  const { agents, mode } = await getSnapshot();
  return Response.json(agents.map((a) => ({ ...publicAgent(a), source: mode })));
}
