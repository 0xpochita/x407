import { connection } from "next/server";
import { overview } from "@/lib/circle/read";
import { handleRead } from "@/lib/data/http";

export async function GET() {
  await connection();
  return handleRead(overview);
}
