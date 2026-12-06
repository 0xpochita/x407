import { connection } from "next/server";
import { matches } from "@/lib/circle/board";
import { handle } from "@/lib/data/http";

// ?finder=0x… previews the legs when a third party found the match.
export async function GET(req: Request) {
  await connection();
  return handle(() => matches(new URL(req.url).searchParams.get("finder") ?? undefined));
}
