import { prepareBundle } from "@/lib/circle/bundles";
import { body, handle } from "@/lib/data/http";

// Body: { deals: [dealId] }. Returns what each debtor and party signs.
export function POST(req: Request) {
  return handle(async () => prepareBundle(await body(req)));
}
