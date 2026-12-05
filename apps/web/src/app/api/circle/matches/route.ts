import { connection } from "next/server";
import { matches } from "@/lib/circle/board";
import { handle } from "@/lib/data/http";

export async function GET() {
  await connection();
  return handle(matches);
}
