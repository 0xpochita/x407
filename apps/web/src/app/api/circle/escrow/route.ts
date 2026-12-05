import { connection } from "next/server";
import { escrowDeals } from "@/lib/circle/escrow";
import { handle } from "@/lib/data/http";

export async function GET() {
  await connection();
  return handle(escrowDeals);
}
