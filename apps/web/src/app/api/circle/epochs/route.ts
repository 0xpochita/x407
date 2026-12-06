import { connection } from "next/server";
import { epochs } from "@/lib/circle/read";
import { handleRead } from "@/lib/data/http";

export async function GET() {
  await connection();
  return handleRead(epochs);
}
