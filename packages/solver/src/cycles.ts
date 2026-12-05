// Finds closed debt cycles. An edge means "from owes to"; only edges with a remaining amount count.
export type Debt = { from: string; to: string; amount: bigint };

export const MIN_LENGTH = 2;
export const MAX_LENGTH = 8;

const key = (a: string) => a.toLowerCase();
const ZERO = BigInt(0);

/**
 * The cycle that removes the most debt (bottleneck times length), or null. Each simple cycle is visited once, from its
 * smallest address. The search stops after `budget` steps and returns the best cycle seen so far.
 */
export function bestCycle(debts: Debt[], budget = 200_000): { members: string[]; amount: bigint } | null {
  const out = new Map<string, { to: string; amount: bigint }[]>();
  const names = new Map<string, string>();
  for (const d of debts) {
    if (d.amount <= ZERO || key(d.from) === key(d.to)) continue;
    names.set(key(d.from), d.from);
    names.set(key(d.to), d.to);
    const list = out.get(key(d.from)) ?? [];
    list.push({ to: key(d.to), amount: d.amount });
    out.set(key(d.from), list);
  }
  let best: { path: string[]; amount: bigint } | null = null;
  const value = (c: { path: string[]; amount: bigint }) => c.amount * BigInt(c.path.length);
  let steps = 0;
  const walk = (start: string, path: string[], min: bigint | null) => {
    for (const e of out.get(path[path.length - 1]!) ?? []) {
      if (++steps > budget) return;
      const amount = min === null || e.amount < min ? e.amount : min;
      if (e.to === start && path.length >= MIN_LENGTH) {
        const found = { path: [...path], amount };
        if (!best || value(found) > value(best)) best = found;
      } else if (e.to > start && path.length < MAX_LENGTH && !path.includes(e.to)) {
        path.push(e.to);
        walk(start, path, amount);
        path.pop();
      }
    }
  };
  for (const start of [...out.keys()].sort()) walk(start, [start], null);
  const result = best as { path: string[]; amount: bigint } | null;
  return result && { members: result.path.map((p) => names.get(p)!), amount: result.amount };
}

/** Debts left after clearing `amount` along the cycle. */
export function applyCycle(debts: Debt[], members: string[], amount: bigint): Debt[] {
  const onCycle = new Set(members.map((m, i) => `${key(m)}|${key(members[(i + 1) % members.length]!)}`));
  return debts.map((d) => (onCycle.has(`${key(d.from)}|${key(d.to)}`) ? { ...d, amount: d.amount - amount } : d)).filter((d) => d.amount > ZERO);
}
