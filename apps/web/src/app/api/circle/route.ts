import { connection } from "next/server";
import { overview } from "@/lib/circle/read";
import { handle } from "@/lib/data/http";

export async function GET() {
  await connection();
  return handle(overview);
}
