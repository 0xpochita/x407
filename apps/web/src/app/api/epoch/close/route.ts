import { getEngine } from "@/lib/data";
import { body, handle, requireOperator } from "@/lib/data/http";

// ENS writes wait for Sepolia confirmations.
export const maxDuration = 60;

// Body: { dueInSeconds? } closes the epoch.
// { action: "default", force? } settles overdue bills; force names one internal TEST borrower.
export function POST(req: Request) {
  return handle(async () => {
    requireOperator(req);
    const b = await body(req);
    if (b.action === "default") return getEngine().settleDefaults({ force: typeof b.force === "string" ? b.force : undefined });
    return getEngine().closeEpoch(b.dueInSeconds === undefined ? undefined : Number(b.dueInSeconds));
  });
}
