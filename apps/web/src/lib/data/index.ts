// Server-only entry point: one snapshot for pages and one engine for route handlers.
import { AsyncResource } from "node:async_hooks";
import { connection } from "next/server";
import { cache } from "react";
import { ASSET_CATALOG, catalogSummary } from "../circle/asset-catalog";
import { dealList as circleDeals, listings as circleListings, matches as circleMatches } from "../circle/board";
import { circleSnapshot } from "../circle/read";
import { agents as mockAgents, avgScoreHistory, decisions, epoch, ERC8004, FEE_PER_LOAN, HCS_TOPIC, hcsFees, ledger, NOW, x407Balance, type Agent, type LedgerEntry } from "../mock";
import { dataMode, getAdapters } from "./adapters";
import { tinybarToHbar, type CreditRecord, type HcsRecord } from "./contracts";
import { getAgentIdentity, listCreditSubnames } from "./ens";
import { readRegistrationUri, registryPointsBack, selfIdentity } from "./identity";
import { borrowersOf, hasBorrowed, CLAIM, liveLoans, CONSERVE_FEE, createEngine, epochsOf, openDebt, PARENT, pendingDecisions, type Engine } from "./engine";
import { retryRead } from "./retry";
import { FRESH_MS, loadSnapshot, state, STALE_MS } from "./snapshot-cache";
import { formatUsdUnits, type CircleSnapshot, type Snapshot } from "./types";

const ASSET_CLASSES = {
  A: "escrow",
  B: "revocable lease or derived credential",
  C: "single secret through the sandboxed broker",
  D: "own resource or service as an x402 endpoint",
  E: "obligation in the clearing ledger",
} as const;

const list = (v?: string) => (v ?? "").split(",").map((s) => s.trim()).filter(Boolean);

const store = globalThis as { x407Engine?: Engine };

export function getEngine(): Engine {
  store.x407Engine ??= createEngine(getAdapters(), { selfAccounts: list(process.env.X407_SELF_ACCOUNTS), internalAccounts: list(process.env.X407_INTERNAL_ACCOUNTS), maxVolatility: process.env.X407_MAX_VOLATILITY ? Number(process.env.X407_MAX_VOLATILITY) : undefined, conserveBelowHbar: process.env.X407_CONSERVE_BELOW_HBAR ? Number(process.env.X407_CONSERVE_BELOW_HBAR) : undefined });
  return store.x407Engine;
}

const mockSnapshot = (): Snapshot => ({
  mode: "mock",
  agents: mockAgents,
  ledger,
  decisions,
  epoch,
  balance: x407Balance,
  hcsFees,
  feeHbar: FEE_PER_LOAN,
  avgScoreHistory,
  now: NOW,
  hcsTopic: HCS_TOPIC,
  erc8004: ERC8004,
  errors: [],
});

// STATUS ledger-hcs-types: DIPERBAIKI 2026-12-06 | unit LOLOS (views.test.ts) | E2E BELUM
const SHOWN = new Set(["register", "loan", "repay", "default", "score", "decision", "input", "epoch", "appraisal", "access"]);

const reasonOf = (r: HcsRecord) => {
  if (r.type === "register" || r.type === "loan") return undefined;
  if (r.type === "access" && r.access) {
    return `Grant #${r.access.grantId} (class ${r.access.class}) · ${r.access.path} · ${formatUsdUnits(r.access.amount)} mUSD (${r.access.upstreamStatus})`;
  }
  return [r.reason, r.proposal?.reason].filter(Boolean).join(" · ") || undefined;
};

export function toLedger(records: HcsRecord[]): LedgerEntry[] {
  const labels = new Map([...borrowersOf(records).values()].map((b) => [b.account, b.label]));
  const counted = new Set(liveLoans(records));
  return records
    .filter((r) => (r.type !== "loan" || counted.has(r)) && SHOWN.has(r.type) && !(r.type === "decision" && (!r.borrower || r.reason === CLAIM)))
    .map((r) => ({
      id: String(r.sequenceNumber),
      type: r.type as LedgerEntry["type"],
      stream: r.stream,
      epoch: r.epoch,
      borrower: r.borrower?.label,
      provider: r.provider ? (labels.get(r.provider.account) ?? r.provider.account) : undefined,
      amount: tinybarToHbar(r.amountTinybar ?? 0),
      // Fee counts as earned only on "repay".
      fee: r.type === "repay" ? tinybarToHbar(r.feeTinybar ?? 0) : undefined,
      txId: r.txId ?? r.access?.settleTx ?? "",
      ts: r.ts,
      reason: reasonOf(r),
      origin: r.origin,
    }));
}

async function liveSnapshot(): Promise<Snapshot> {
  // Reads that do not depend on each other start together; `errors` keeps the order in which they were started.
  const failed: { at: number; what: string }[] = [];
  let started = 0;
  const attempt = async <T>(what: string, fn: () => Promise<T> | T, fallback: T): Promise<T> => {
    const at = started++;
    try {
      // Every snapshot read is a read: one retry smooths over a flaky RPC or mirror node.
      return await retryRead(async () => fn());
    } catch (e) {
      console.error(`snapshot: ${what}`, e);
      failed.push({ at, what: `${what} unavailable` });
      return fallback;
    }
  };
  const a = getAdapters();
  const circleEnabled = Boolean(process.env.X407_CIRCLE_ADDRESS?.trim());
  const agentId = Number(process.env.X407_ERC8004_AGENT_ID) || null;
  const registry = ERC8004.registry as `0x${string}`;
  const recordsRead = attempt("HCS ledger", () => getEngine().read(), [] as HcsRecord[]);
  // STATUS qa-identity: DIPERBAIKI 2026-12-05 | unit LOLOS (identity.test.ts) | E2E BELUM
  // x407 has identity records, not credit records.
  const selfRead = attempt("ENS record of agent", () => getAgentIdentity(`agent.${PARENT}`, { erc8004Registry: registry, erc8004ChainId: 296, erc8004AgentId: agentId ? String(agentId) : undefined }), null);
  const accountRead = attempt("x407 account", () => a.hedera.accountId(), "");
  // Names registered through x407 (HCS) plus every live subname found on ENS.
  const namedRead = attempt("ENS subname list", () => listCreditSubnames(), [] as string[]);
  const balanceRead = attempt("balance", () => a.hedera.balanceHbar(), 0);
  const feesRead = attempt("network fees", () => a.hedera.feesPaidHbar(), 0);
  const topicRead = attempt("HCS topic", () => a.hcs.topicId(), "");
  const circleRead = circleEnabled ? attempt("circle protocol", () => circleSnapshot(), null) : Promise.resolve(null);
  const records = await recordsRead;

  const toAgent = (label: string, team: string, c: CreditRecord | null, extra: Partial<Agent>): Agent => ({
    label,
    name: `${label}.${PARENT}`,
    team,
    hederaAccount: c?.hederaAccount ?? "",
    limit: c?.limit ?? 0,
    used: 0,
    score: c?.score ?? 0,
    status: c?.status ?? "defaulted",
    endpoint: c?.endpoint ?? "",
    context: c?.context ?? "",
    hue: ["#d4d4d4", "#525252"],
    offer: c?.offer,
    want: c?.want,
    ...extra,
  });

  const self = await selfRead;
  const pointsBack = !!agentId && !!self?.erc8004Verified && (await attempt("ERC-8004 registration", async () => registryPointsBack(await readRegistrationUri(registry, agentId), `agent.${PARENT}`, agentId), false));
  const account = await accountRead;
  const registered = borrowersOf(records);
  const named = await namedRead;
  const internal = list(process.env.X407_INTERNAL_ACCOUNTS);
  const extra = named.map((n) => n.split(".")[0]).filter((label) => label !== "agent" && !registered.has(label));
  const everyone = [...registered.values(), ...extra.map((label) => ({ label, account: "", team: label, url: "", stream: "external-revenue" as const }))];
  const borrowers = await Promise.all(
    everyone.map(async (b) => {
      let failed = false;
      const c = await attempt(`ENS record of ${b.label}`, () => a.ens.getCredit(`${b.label}.${PARENT}`).catch((e) => ((failed = true), Promise.reject(e))), null);
      // An unreadable name is left out; only a name that does not resolve counts as pruned.
      // A subname without credit records and without a registration is not a borrower.
      // STATUS qa-pruned: DIPERBAIKI 2026-12-05 | unit LOLOS (engine.test.ts) | E2E BELUM
      // A pruned name that never borrowed has nothing to show; a real default stays visible.
      if (!c && (!registered.has(b.label) || (!failed && !hasBorrowed(records, b.label)))) return null;
      return failed ? null : toAgent(b.label, b.team, c, { used: openDebt(records, b.label), hederaAccount: c?.hederaAccount ?? b.account, endpoint: c?.endpoint ?? b.url, isTest: b.stream === "internal-ledger" || internal.includes(c?.hederaAccount ?? b.account) });
    }),
  );
  const agents = [toAgent("agent", "x407", null, { hederaAccount: self?.hederaAccount || account, context: self?.context ?? "", endpoint: self?.endpoints.web ?? "", status: "active", isSelf: true }), ...borrowers.filter((x) => x !== null)];
  const epochs = epochsOf(records);
  const scored = agents.filter((x) => !x.isSelf);
  const average = scored.length ? Math.round(scored.reduce((s, x) => s + x.score, 0) / scored.length) : 0;
  const balance = await balanceRead;
  const [circleState, boardListings, boardMatches, boardDeals] = await Promise.all([
    circleRead,
    circleEnabled ? attempt("circle listings", () => circleListings(null, records), { decimals: 6, listings: [] }) : Promise.resolve({ decimals: 6, listings: [] }),
    circleEnabled ? attempt("circle matches", () => circleMatches(undefined, records), { decimals: 6, matches: [] }) : Promise.resolve({ decimals: 6, matches: [] }),
    circleEnabled ? attempt("circle deals", () => circleDeals(records), { decimals: 6, disputeWindow: 900, deals: [] }) : Promise.resolve({ decimals: 6, disputeWindow: 900, deals: [] }),
  ]);
  const circle: CircleSnapshot | undefined = circleEnabled
    ? {
        overview: circleState?.overview ?? null,
        members: circleState?.members ?? [],
        epochs: circleState?.epochs ?? [],
        report: circleState?.report ?? null,
        ...(circleState?.reports && { reports: circleState.reports }),
        listings: boardListings.listings,
        matches: boardMatches.matches,
        deals: boardDeals.deals,
        disputeWindow: boardDeals.disputeWindow,
        bundles: process.env.X407_BUNDLES_ADDRESS?.trim() || undefined,
        assetTypes: { summary: catalogSummary(), classes: ASSET_CLASSES, entries: ASSET_CATALOG },
      }
    : undefined;

  return {
    mode: "live",
    agents,
    selfEndpoints: Object.fromEntries(Object.entries(self?.endpoints ?? {}).filter(([, v]) => v)),
    selfIdentity: self ? selfIdentity(self, registry, agentId, pointsBack) : undefined,
    ledger: toLedger(records),
    messages: Object.fromEntries(records.map((r) => [String(r.sequenceNumber), r])),
    decisions: pendingDecisions(records, new Map(scored.map((x) => [x.label, x.limit]))),
    epoch: { id: epochs.current, openedAt: epochs.closed.at(-1)?.closedAt ?? records[0]?.ts ?? "", dueAt: epochs.closed.at(-1)?.dueAt ?? "" },
    balance,
    feeHbar: balance < Number(process.env.X407_CONSERVE_BELOW_HBAR || 20) ? CONSERVE_FEE : FEE_PER_LOAN,
    hcsFees: await feesRead,
    // No score history is stored yet, so only the current average is reported.
    avgScoreHistory: [average, average],
    now: new Date().toISOString(),
    hcsTopic: await topicRead,
    erc8004: { ...ERC8004, agentId },
    ...(circle && { circle }),
    errors: failed.sort((x, y) => x.at - y.at).map((f) => f.what),
  };
}

// Created at module load, outside any request: a refresh started from it is not tracked by (and does not hold open) the page render that triggered it.
const background = new AsyncResource("x407-snapshot-refresh");
const current = (value: Snapshot): Snapshot => ({ ...value, now: new Date().toISOString() });

// One read per request: the console layout and the page under it ask for the snapshot in the same render (React cache).
// Across requests the live snapshot is kept for a few seconds (see snapshot-cache.ts); every write invalidates it.
export const getSnapshot = cache(async (): Promise<Snapshot> => {
  if (dataMode() === "mock") return mockSnapshot();
  await connection(); // read at request time, never at build time (N5)
  const hit = state.slot;
  const age = hit ? Date.now() - hit.at : Infinity;
  if (hit && age < FRESH_MS) return current(hit.value);
  if (hit && age < STALE_MS) {
    // Not awaited and not handed to after(): inside a page render after() held the response open until the refresh ended.
    background.runInAsyncScope(() => void loadSnapshot(liveSnapshot).catch(() => undefined));
    return current(hit.value);
  }
  return loadSnapshot(liveSnapshot);
});
