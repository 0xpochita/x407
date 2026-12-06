import { connection } from "next/server";
import { vouchers } from "@/lib/circle/read";
import { handleRead } from "@/lib/data/http";

export async function GET(req: Request) {
  await connection();
  return handleRead(() => vouchers(new URL(req.url).searchParams.get("epoch")));
}
