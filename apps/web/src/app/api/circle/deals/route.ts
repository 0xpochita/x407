import { connection } from "next/server";
import { dealList } from "@/lib/circle/board";
import { handle } from "@/lib/data/http";

export async function GET() {
  await connection();
  return handle(dealList);
}
