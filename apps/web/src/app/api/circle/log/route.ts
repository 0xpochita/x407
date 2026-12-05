import { logEpochEvents } from "@/lib/circle/log";
import { handle, requireOperator } from "@/lib/data/http";

export const maxDuration = 60;

// Operator or keeper: writes HCS messages for closeEpoch / clearing / commit / finalize events not logged yet.
export function POST(req: Request) {
  return handle(async () => {
    requireOperator(req);
    return logEpochEvents();
  });
}
