import { getEngine } from "@/lib/data";
import { body, handle, requireOperator } from "@/lib/data/http";

// ENS writes wait for Sepolia confirmations.
export const maxDuration = 60;

// Body: { label }. Asks the credit officer for a new limit proposal (F7).
export function POST(req: Request) {
  return handle(async () => {
    requireOperator(req);
    return getEngine().reviewLimit(String((await body(req)).label ?? ""));
  });
}
