import { logCircleEvents } from "@/lib/circle/audit";
import { handle, requireOperator } from "@/lib/data/http";

export const maxDuration = 60;

export function POST(req: Request) {
  return handle(async () => {
    requireOperator(req);
    return logCircleEvents();
  });
}
