import { ASSET_CATALOG, REFUSED, catalogSummary, classify } from "@/lib/circle/asset-catalog";

// What can be bartered and how each kind is delivered (classes A-E; X refused).
// ?check=<assetType>&class=<A-E> classifies one listing type.
export function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const check = q.get("check");
  if (check) return Response.json({ assetType: check, ...classify(check, q.get("class") ?? undefined) });
  const cls = q.get("class");
  const entries = cls ? ASSET_CATALOG.filter((e) => e.class === cls) : ASSET_CATALOG;
  return Response.json({ summary: catalogSummary(), classes: { A: "escrow", B: "revocable lease or derived credential", C: "single secret through the sandboxed broker", D: "own resource or service as an x402 endpoint", E: "obligation in the clearing ledger" }, entries, refused: REFUSED });
}
