import { connection } from "next/server";
import { members } from "@/lib/circle/read";
import { handleRead } from "@/lib/data/http";

export async function GET() {
  await connection();
  return handleRead(members);
}
