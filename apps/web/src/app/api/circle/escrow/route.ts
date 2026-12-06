import { connection } from "next/server";
import { escrowDeals } from "@/lib/circle/escrow";
import { handleRead } from "@/lib/data/http";

export async function GET() {
  await connection();
  return handleRead(escrowDeals);
}
