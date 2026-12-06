// One pass of the solver (phase Clearing) and the keeper (phase Final). Chain access is injected for tests.
import { applyCycle, bestCycle, type Debt } from "./cycles.js";

export type Phase = "NotStarted" | "Open" | "Clearing" | "Payment" | "Final";
export type Pair = { epoch: number; debtor: string; creditor: string };

export type Circle = {
  /** Pairs seen in VoucherRegistered events. */
  pairs(): Promise<Pair[]>;
  phaseOf(epoch: number): Promise<Phase>;
  remaining(pair: Pair): Promise<bigint>;
  clearCycle(epoch: number, members: string[]): Promise<string>;
  settleFromStake(pair: Pair): Promise<string>;
};

export type Action =
  | { kind: "clear"; epoch: number; members: string[]; amount: string; txHash: string }
  | { kind: "slash"; epoch: number; debtor: string; creditor: string; txHash: string }
  | { kind: "error"; epoch: number; message: string };

// The first line of a contract revert ends with a colon; the reason is on the next line.
const message = (e: unknown) => {
  if (!(e instanceof Error)) return String(e);
  const [first = "", ...rest] = e.message.split("\n").map((l) => l.trim()).filter(Boolean);
  return first.endsWith(":") && rest[0] ? `${first} ${rest[0]}` : first;
};

async function debtsOf(circle: Circle, pairs: Pair[]): Promise<Debt[]> {
  const all = await Promise.all(pairs.map(async (p) => ({ from: p.debtor, to: p.creditor, amount: await circle.remaining(p) })));
  return all.filter((d) => d.amount > BigInt(0));
}

/** `minEpoch`: ignore older epochs (a scheduled run only needs the recent ones). */
export async function runOnce(circle: Circle, options: { minEpoch?: number } = {}): Promise<Action[]> {
  const actions: Action[] = [];
  const unique = new Map((await circle.pairs()).map((p) => [`${p.epoch}|${p.debtor}|${p.creditor}`.toLowerCase(), p]));
  const epochs = [...new Set([...unique.values()].map((p) => p.epoch))].filter((e) => e >= (options.minEpoch ?? 0)).sort((a, b) => a - b);
  for (const epoch of epochs) {
    const pairs = [...unique.values()].filter((p) => p.epoch === epoch);
    const phase = await circle.phaseOf(epoch);
    if (phase === "Clearing") {
      let debts = await debtsOf(circle, pairs);
      // Every cycle removes at least one edge, so this ends.
      for (let cycle = bestCycle(debts); cycle; cycle = bestCycle(debts)) {
        try {
          const txHash = await circle.clearCycle(epoch, cycle.members);
          actions.push({ kind: "clear", epoch, members: cycle.members, amount: String(cycle.amount), txHash });
        } catch (e) {
          // Someone else may have cleared first, or the window closed: stop and look again next pass.
          actions.push({ kind: "error", epoch, message: message(e) });
          break;
        }
        debts = applyCycle(debts, cycle.members, cycle.amount);
      }
    } else if (phase === "Final") {
      for (const pair of pairs) {
        if ((await circle.remaining(pair)) === BigInt(0)) continue;
        try {
          actions.push({ kind: "slash", ...pair, txHash: await circle.settleFromStake(pair) });
        } catch (e) {
          actions.push({ kind: "error", epoch, message: message(e) });
        }
      }
    }
  }
  return actions;
}
