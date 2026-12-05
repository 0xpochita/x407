import { getEngine, getSnapshot } from "@/lib/data";
import { findIn } from "@/lib/data/types";
import { EngineError } from "@/lib/data/engine";
import { body, handle, requireBorrower } from "@/lib/data/http";

// ENS writes wait for Sepolia confirmations.
export const maxDuration = 60;

// Body: { from, to } (labels or ENS names). The proposer authenticates as `from`.
export function POST(req: Request) {
  return handle(async () => {
    const b = await body(req);
    const { agents } = await getSnapshot();
    const from = findIn(agents, String(b.from ?? ""));
    const to = findIn(agents, String(b.to ?? ""));
    if (!from || !to) throw new EngineError("Unknown party", 404);
    requireBorrower(req, from.label);
    return getEngine().proposeBarter(from, to);
  });
}
