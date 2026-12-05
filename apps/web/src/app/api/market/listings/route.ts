import { connection } from "next/server";
import { getSnapshot } from "@/lib/data";

export async function GET() {
  await connection();
  const { agents, mode } = await getSnapshot();
  return Response.json(
    agents.flatMap((a) =>
      (["offer", "want"] as const).flatMap((side) => (a[side] ? [{ side, name: a.name, hederaAccount: a.hederaAccount, creditLimit: a.limit, listing: a[side], source: mode }] : [])),
    ),
  );
}
