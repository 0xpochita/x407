import { connection } from "next/server";
import { epochs } from "@/lib/circle/read";
import { handle } from "@/lib/data/http";

export async function GET() {
  await connection();
  return handle(epochs);
}
