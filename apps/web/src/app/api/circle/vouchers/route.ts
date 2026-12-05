import { connection } from "next/server";
import { vouchers } from "@/lib/circle/report";
import { handle } from "@/lib/data/http";

export async function GET(req: Request) {
  await connection();
  return handle(() => vouchers(new URL(req.url).searchParams.get("epoch")));
}
