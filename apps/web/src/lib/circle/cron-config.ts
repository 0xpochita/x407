// Settings of the scheduled epoch run (pure, so they can be tested without a chain).
import { timingSafeEqual } from "node:crypto";
import { parseEther } from "viem";

/** The scheduler sends `Authorization: Bearer <CRON_SECRET>`; `x-cron-secret` is accepted for other callers. */
export function cronAllowed(headers: Headers, secret: string | undefined) {
  if (!secret || secret.length < 16) return "unset" as const;
  const given = headers.get("authorization")?.replace(/^Bearer\s+/i, "") || headers.get("x-cron-secret") || "";
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b) ? ("ok" as const) : ("denied" as const);
}

/** Budget in wei: X407_CRON_BUDGET_HBAR (default 0.5), never more than the balance. */
export function budgetWei(env: string | undefined, balance: bigint) {
  let want: bigint;
  try {
    want = parseEther(env?.trim() || "0.5");
  } catch {
    want = parseEther("0.5");
  }
  return want < balance ? want : balance;
}

/** Epochs to look at: the last `X407_CRON_LOOKBACK` (default 12, one hour) and no further than epoch 1. */
export function firstEpoch(current: number, env: string | undefined) {
  const n = Number(env);
  return Math.max(1, current - (Number.isInteger(n) && n >= 1 && n <= 500 ? n : 12));
}

export function relayerKey(...candidates: (string | undefined)[]) {
  for (const c of candidates) {
    const k = c?.replace(/^0x/, "").slice(-64);
    if (k && /^[0-9a-fA-F]{64}$/.test(k)) return `0x${k}` as `0x${string}`;
  }
  return undefined;
}
