import { relayBundle } from "@/lib/circle/bundles";
import { body, handle, requireOperator } from "@/lib/data/http";

export const maxDuration = 60;

// Operator only (the relayer pays gas). Body: { deals, epoch, voucherSignatures, partySignatures }.
export function POST(req: Request) {
  return handle(async () => {
    requireOperator(req);
    return relayBundle(await body(req));
  });
}
