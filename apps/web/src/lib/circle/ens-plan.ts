// Which circle ENS records are out of date. credit.limit stays untouched: it is the HBAR lending limit.
export const CIRCLE_KEYS = {
  limit: "x407.circle.limit", // circle credit limit in token units (6 decimals) as a string
  status: "x407.circle.status", // "Active" | "Suspended"
} as const;

export type Member = { account: string | null; status: string; creditLimit: string };
export type Named = { name: string; hederaAccount: string; limit: string; status: string };
export type Write = { name: string; key: string; value: string };

/** Records to write for every subname whose hedera.account belongs to a circle member. */
export function planWrites(members: Member[], names: Named[]): Write[] {
  const byAccount = new Map(members.filter((m) => m.account && (m.status === "Active" || m.status === "Suspended")).map((m) => [m.account!, m]));
  return names.flatMap((n) => {
    const m = byAccount.get(n.hederaAccount);
    if (!m) return [];
    return [
      ...(n.limit === m.creditLimit ? [] : [{ name: n.name, key: CIRCLE_KEYS.limit, value: m.creditLimit }]),
      ...(n.status === m.status ? [] : [{ name: n.name, key: CIRCLE_KEYS.status, value: m.status }]),
    ];
  });
}
