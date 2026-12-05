import { connection } from "next/server";
import { epochList } from "@/lib/circle/report";
import { handle } from "@/lib/data/http";

export async function GET() {
  await connection();
  return handle(epochList);
}
