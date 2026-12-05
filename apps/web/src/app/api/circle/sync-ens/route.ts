import { syncCircleEns } from "@/lib/circle/ens-sync";
import { handle, requireOperator } from "@/lib/data/http";

export const maxDuration = 60;

// Operator or keeper: writes x407.circle.limit / x407.circle.status for members that own a credit subname.
export function POST(req: Request) {
  return handle(async () => {
    requireOperator(req);
    return syncCircleEns();
  });
}
