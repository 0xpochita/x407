import { connection } from "next/server";
import { addListing, listings } from "@/lib/circle/board";
import { body, handle, handleRead } from "@/lib/data/http";

export const maxDuration = 60;

export async function GET(req: Request) {
  await connection();
  return handleRead(() => listings(new URL(req.url).searchParams.get("assetType")));
}

// Body: the listing fields plus signature (personal_sign of "x407:listing:1:<keccak256 of the canonical JSON>").
export function POST(req: Request) {
  return handle(async () => addListing(await body(req)));
}
