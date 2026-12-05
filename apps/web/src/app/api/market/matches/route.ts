import { connection } from "next/server";
import { matches } from "@/lib/credit";
import { getSnapshot } from "@/lib/data";

export async function GET() {
  await connection();
  const { agents, mode } = await getSnapshot();
  return Response.json(matches(agents).map(({ seller, buyer }) => ({ seller: seller.name, buyer: buyer.name, listing: seller.offer, source: mode })));
}
