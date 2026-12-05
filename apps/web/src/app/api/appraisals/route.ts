import { body, handle, requireOperator } from "@/lib/data/http";
import { appraise, parseInput } from "@/lib/sandbox/appraiser";

// Sandbox start + HCS publish.
export const maxDuration = 60;

// Body: { asset: { title, assetType, assetClass: "A"|"B"|"C"|"D" }, askPrice?, comparables: [{ price, ageDays? }] } (prices in mUSD).
// Runs the price rule in an isolated sandbox without network access and logs the I/O hashes on HCS (BX).
export function POST(req: Request) {
  return handle(async () => {
    requireOperator(req);
    return appraise(parseInput(await body(req)));
  });
}
