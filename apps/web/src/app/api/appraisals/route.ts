import { body, handle, requireOperator } from "@/lib/data/http";
import { appraise, parseInput } from "@/lib/sandbox/appraiser";

// Sandbox start + HCS publish.
export const maxDuration = 60;

// Body: { asset: { title, assetType, assetClass: "A"|"B"|"C"|"D" }, askPrice?, comparables: [{ price, ageDays? }], mode?: "rule"|"llm" } (prices in mUSD).
// Runs rule mode in a networkless sandbox, or llm mode (Sandscale allowlist if permitted, else server "not isolated"), and logs hashes on HCS (BX).
export function POST(req: Request) {
  return handle(async () => {
    requireOperator(req);
    return appraise(parseInput(await body(req)));
  });
}
