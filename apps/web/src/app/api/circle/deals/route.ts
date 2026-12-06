import { connection } from "next/server";
import { dealList } from "@/lib/circle/board";
import { handleRead } from "@/lib/data/http";

export async function GET() {
  await connection();
  return handleRead(dealList);
}
