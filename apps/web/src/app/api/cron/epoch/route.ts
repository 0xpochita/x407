import { connection } from "next/server";
import { runEpochCron } from "@/lib/circle/cron";
import { cronAllowed } from "@/lib/circle/cron-config";
import { handle } from "@/lib/data/http";
import { EngineError } from "@/lib/data/engine";

export const maxDuration = 60;

// Scheduled run (see vercel.json or scripts/cron-epoch.sh). Needs CRON_SECRET; without it the route stays closed (503).
// Env: X407_CRON_BUDGET_HBAR (default 0.5 per run), X407_CRON_LOOKBACK (default 12 epochs), X407_RELAYER_PRIVATE_KEY.
async function run(req: Request) {
  await connection();
  return handle(async () => {
    const allowed = cronAllowed(req.headers, process.env.CRON_SECRET);
    if (allowed === "unset") throw new EngineError("CRON_SECRET is not configured", 503);
    if (allowed === "denied") throw new EngineError("Cron secret required", 401);
    return runEpochCron();
  });
}

export const GET = run;
export const POST = run;
