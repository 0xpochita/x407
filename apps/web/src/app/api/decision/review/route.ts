import { getEngine } from "@/lib/data";
import { body, handle, requireOperator } from "@/lib/data/http";

// Body: { label }. Asks the credit officer for a new limit proposal (F7).
export function POST(req: Request) {
  return handle(async () => {
    requireOperator(req);
    return getEngine().reviewLimit(String((await body(req)).label ?? ""));
  });
}
