import { isAddress } from "viem";
import { headroom } from "@/lib/data/barter-x402";

export async function GET(req: Request) {
  const address = new URL(req.url).searchParams.get("address");
  if (!address || !isAddress(address)) return Response.json({ error: "Invalid address" }, { status: 400 });
  try { return Response.json(await headroom(address), { headers: { "cache-control": "no-store" } }); }
  catch { return Response.json({ error: "Circle unavailable" }, { status: 503 }); }
}
