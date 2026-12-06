"use client";

import { useState } from "react";
import { review, type Review } from "@/lib/credit";
import { billedEpoch, findIn, formatUsdUnits, resolveCircleAgent, shortAddress, type Snapshot } from "@/lib/data/types";
import { FEE_PER_LOAN, MAX_PRINCIPAL, type Decision } from "@/lib/mock";
import { useRouter } from "next/navigation";
import { api, TokenField, useData, useOperatorToken } from "./data";
import { Icon, type IconName } from "./icons";
import { Avatar, hbar, Hbar } from "./ui";

// Mock mode bills the open epoch. Live mode bills every loan not yet repaid or written off.
const billsOf = ({ agents, ledger, epoch, mode, messages }: Snapshot) =>
  agents
    .filter((a) => !a.isSelf)
    .map((a) => {
      const mine = ledger.filter((e) => e.borrower === a.label);
      const settled = mine.findLastIndex((e) => e.type === "repay" || e.type === "default");
      const loans = (mode === "live" ? mine.slice(settled + 1).filter((e) => e.epoch <= billedEpoch({ epoch, mode })) : mine.filter((e) => e.epoch === epoch.id)).filter((e) => e.type === "loan");
      const principal = loans.reduce((s, e) => s + e.amount, 0);
      const fee = loans.reduce((s, e) => s + (((messages?.[e.id] as { feeTinybar?: number } | undefined)?.feeTinybar ?? FEE_PER_LOAN * 1e8) / 1e8), 0);
      return { agent: a, count: loans.length, principal, fee, total: principal + fee };
    })
    .filter((b) => b.count > 0);

const LOW = 20;
const tag = "rounded-md px-2 py-0.5 text-[11px] font-medium";

type Column = { id: Review | "approved" | "rejected"; title: string; dot: string; hint: string };

const columns: Column[] = [
  { id: "needs-approval", title: "Needs approval", dot: "bg-warn", hint: "Above 10 HBAR" },
  { id: "auto", title: "Applied", dot: "bg-ok", hint: "Within guardrails" },
  { id: "rejected", title: "Blocked", dot: "bg-bad", hint: "Guardrail or operator" },
];

function Kpi({ icon, label, value, pill, tone }: { icon: IconName; label: string; value: React.ReactNode; pill: string; tone: "ok" | "warn" | "bad" | "muted" }) {
  const pillTone = tone === "ok" ? "bg-ok-soft text-ok" : tone === "warn" ? "bg-warn-soft text-warn" : tone === "bad" ? "bg-bad-soft text-bad" : "bg-surface text-muted";
  return (
    <div className="rounded-2xl border border-line bg-panel p-4">
      <div className="flex items-start justify-between">
        <span className="grid size-9 place-items-center rounded-full bg-surface text-muted">
          <Icon name={icon} className="size-4" />
        </span>
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${pillTone}`}>{pill}</span>
      </div>
      <div className="mt-4 text-xs text-muted">{label}</div>
      <div className="text-2xl font-semibold tabular-nums">{value}</div>
    </div>
  );
}

function Gauge({ value }: { value: number }) {
  const ticks = 64;
  const sweep = 270;
  const on = Math.round((value / 100) * ticks);
  const low = Math.round((LOW / 100) * ticks);
  return (
    <svg viewBox="0 0 200 200" className="mx-auto size-56" aria-label={`balance ${value} HBAR`}>
      {Array.from({ length: ticks }, (_, i) => {
        const a = ((-sweep / 2 + (i / (ticks - 1)) * sweep - 90) * Math.PI) / 180;
        const r1 = i === low ? 70 : 76;
        const color = i < on ? (value < LOW ? "var(--warn)" : "var(--accent)") : i === low ? "var(--warn)" : "var(--line)";
        const pt = (r: number, f: (x: number) => number) => (100 + r * f(a)).toFixed(2);
        return <line key={i} x1={pt(r1, Math.cos)} y1={pt(r1, Math.sin)} x2={pt(92, Math.cos)} y2={pt(92, Math.sin)} stroke={color} strokeWidth={2.4} strokeLinecap="round" />;
      })}
      <text x="100" y="96" textAnchor="middle" className="fill-fg text-[26px] font-semibold">
        {hbar(value)}
      </text>
      <text x="100" y="118" textAnchor="middle" className="fill-muted text-[10px]">
        x407 balance
      </text>
    </svg>
  );
}

function ProposalCard({ d, status, onDecide }: { d: Decision; status: Column["id"]; onDecide?: (v: "approved" | "rejected") => void }) {
  const { agents } = useData();
  const a = findIn(agents, d.borrower)!;
  const grow = Math.round(((d.proposal.limit - d.currentLimit) / d.currentLimit) * 100);
  const blocked = status === "rejected";
  return (
    <article className="rounded-xl border border-line bg-panel p-3.5 shadow-sm">
      <div className="flex items-center gap-2 text-[11px] text-muted">
        <Avatar agent={a} size={18} />
        {a.name}
      </div>
      <div className="mt-2 text-sm font-semibold tabular-nums">
        <Hbar n={d.currentLimit} /> → <Hbar n={d.proposal.limit} />
      </div>
      <p className="mt-1 text-xs text-muted">{d.proposal.reason}</p>
      <div className="mt-3 flex items-center justify-between">
        <span className={`${tag} ${grow > 50 ? "bg-bad-soft text-bad" : grow > 25 ? "bg-warn-soft text-warn" : "bg-accent-soft text-accent"}`}>+{grow}%</span>
        <span className="text-[11px] text-muted tabular-nums">
          {d.proposal.limit}/{MAX_PRINCIPAL} HBAR cap
        </span>
      </div>
      <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-surface">
        <div className={`h-full rounded-full ${blocked ? "bg-bad" : "bg-accent"}`} style={{ width: `${Math.min(100, (d.proposal.limit / MAX_PRINCIPAL) * 100)}%` }} />
      </div>
      <div className="mt-3 flex items-center gap-1.5 border-t border-line pt-3">
        {onDecide ? (
          <>
            <button onClick={() => onDecide("approved")} className="inline-flex items-center gap-1 rounded-md bg-fg px-2.5 py-1 text-xs font-medium text-bg">
              <Icon name="check" className="size-3" /> Approve
            </button>
            <button onClick={() => onDecide("rejected")} className="inline-flex items-center gap-1 rounded-md border border-line px-2.5 py-1 text-xs font-medium">
              <Icon name="x" className="size-3" /> Reject
            </button>
          </>
        ) : (
          <span className="text-[11px] text-muted">score {d.proposal.score}</span>
        )}
        <span className="ml-auto text-[10px] text-muted">logged to HCS</span>
      </div>
    </article>
  );
}

export function OperatorPanel() {
  const snapshot = useData();
  const { decisions, epoch, mode, circle } = snapshot;
  const live = mode === "live";
  const bills = billsOf(snapshot);
  const circleReport = live ? circle?.report : null;
  const router = useRouter();
  const [token, setToken] = useOperatorToken();
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [closedNow, setClosed] = useState(false);
  const [paid, setPaid] = useState<Record<string, "paid" | "defaulted">>({});
  const [verdicts, setVerdicts] = useState<Record<string, "approved" | "rejected">>({});
  const [balance, setBalance] = useState(snapshot.balance);
  const low = balance < LOW;
  const closed = closedNow || (live && !!epoch.dueAt);

  const call = async (path: string, body: unknown) => {
    setBusy(true);
    setNotice("");
    const res = await api(path, body, token).catch(() => null);
    setBusy(false);
    if (!res?.ok) setNotice(res?.message ?? "Network error. Check the ledger before retrying.");
    router.refresh();
    return res;
  };
  const closeEpoch = async () => {
    if (!live) return setClosed(true);
    if ((await call("/api/epoch/close", {}))?.ok) setNotice("Epoch closed. Bills are due in 24 hours.");
  };
  const decideOn = (id: string, v: "approved" | "rejected") => (live ? void call(`/api/decision/${id}/approve`, { approve: v === "approved" }) : setVerdicts({ ...verdicts, [id]: v }));

  const statusOf = (d: Decision): Column["id"] => {
    const r = review(d.currentLimit, d.proposal.limit);
    if (r !== "needs-approval") return r;
    const v = verdicts[d.id];
    return v === "approved" ? "auto" : v === "rejected" ? "rejected" : "needs-approval";
  };

  const pending = decisions.filter((d) => statusOf(d) === "needs-approval").length;
  const owed = bills.filter((b) => !paid[b.agent.label]).reduce((s, b) => s + b.total, 0);

  return (
    <div className="space-y-3 px-4 sm:px-6">
      {live && <TokenField token={token} onChange={setToken} />}
      {notice && <p role="status" className="rounded-lg bg-warn-soft px-3 py-2 text-xs text-warn">{notice}</p>}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi icon="ledger" label={`Epoch ${billedEpoch(snapshot)} bills`} value={<Hbar n={owed} />} pill={closed ? "billed" : "open"} tone={closed ? "warn" : "muted"} />
        <Kpi icon="operator" label="Proposals pending" value={String(pending)} pill={pending ? "action needed" : "clear"} tone={pending ? "warn" : "ok"} />
        <Kpi icon="bolt" label="x407 balance" value={<Hbar n={balance} />} pill={low ? "conserve" : "healthy"} tone={low ? "warn" : "ok"} />
        <Kpi icon="check" label="Fee per loan" value={<Hbar n={live ? snapshot.feeHbar : low ? 1.5 : 1} />} pill="adaptive" tone="muted" />
      </div>

      <section className="rounded-2xl border border-line bg-panel p-4">
        {live && (
          <div className="mb-3 flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-muted">Request a limit review:</span>
            {snapshot.agents
              .filter((a) => !a.isSelf && a.status === "active")
              .map((a) => (
                <button key={a.label} disabled={busy} onClick={() => void call("/api/decision/review", { label: a.label })} className="rounded-md border border-line px-2 py-0.5 text-xs font-medium hover:bg-surface disabled:opacity-40">
                  {a.label}
                </button>
              ))}
          </div>
        )}
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold">Limit proposals</h2>
            <p className="text-xs text-muted">The LLM proposes, code enforces: max 20 HBAR, at most +50% per epoch, operator approval above 10 HBAR.</p>
          </div>
        </div>
        <div className="mt-4 grid gap-3 lg:grid-cols-3">
          {columns.map((c) => {
            const list = decisions.filter((d) => statusOf(d) === c.id);
            return (
              <div key={c.id} className="rounded-xl bg-surface-2 p-2.5">
                <div className="flex items-center gap-2 px-1 pb-2.5">
                  <span className={`size-2 rounded-full ${c.dot}`} />
                  <span className="text-sm font-medium">{c.title}</span>
                  <span className="rounded-full bg-surface px-1.5 text-[11px] text-muted tabular-nums">{list.length}</span>
                  <span className="ml-auto text-[11px] text-muted">{c.hint}</span>
                </div>
                <div className="space-y-2.5">
                  {list.map((d) => (
                    <ProposalCard key={d.id} d={d} status={c.id} onDecide={c.id === "needs-approval" ? (v) => decideOn(d.id, v) : undefined} />
                  ))}
                  {list.length === 0 && <div className="rounded-xl border border-dashed border-line px-3 py-6 text-center text-xs text-muted">Nothing here</div>}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <div className="grid gap-3 lg:grid-cols-[1.4fr_1fr]">
        <section className="rounded-2xl border border-line bg-panel">
          <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
            <div>
              <h2 className="text-base font-semibold">Epoch {billedEpoch(snapshot)} billing</h2>
              <p className="text-xs text-muted">
                {epoch.dueAt ? `Due ${new Date(epoch.dueAt).toUTCString().replace("GMT", "UTC")}` : "Not closed yet"}
                {circleReport ? ` · circle #${circleReport.epoch} (${circleReport.phase}): cleared ${formatUsdUnits(circleReport.totals.cleared)}/${formatUsdUnits(circleReport.totals.gross)} mUSD, slashed ${formatUsdUnits(circleReport.totals.slashed)} mUSD` : ""}
              </p>
            </div>
            <button onClick={closeEpoch} disabled={busy || (!live && closed)} className="rounded-full bg-fg px-4 py-1.5 text-xs font-semibold text-bg transition hover:brightness-110 disabled:opacity-40">
              {!live && closed ? "Epoch closed" : "Close epoch"}
            </button>
          </div>
          <ul className="divide-y divide-line">
            {bills.map((b) => {
              const st = paid[b.agent.label];
              return (
                <li key={b.agent.label} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <Avatar agent={b.agent} size={36} />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium">{b.agent.name}</div>
                    <div className="text-xs text-muted">
                      {b.count} loan{b.count > 1 ? "s" : ""} · principal <Hbar n={b.principal} /> + fee <Hbar n={b.fee} />
                    </div>
                  </div>
                  {!closed ? (
                    <span className="text-sm font-medium tabular-nums"><Hbar n={b.total} /></span>
                  ) : live ? (
                    <div className="flex items-center gap-1.5">
                      <span className={`${tag} bg-warn-soft text-warn`}>402 · <Hbar n={b.total} /></span>
                      <button disabled={busy} onClick={() => void call(`/api/credit/bill/${b.agent.label}`, {})} className="rounded-md border border-line px-2 py-0.5 text-xs font-medium hover:bg-surface">
                        Verify payment
                      </button>
                      <button disabled={busy} onClick={() => void call("/api/epoch/close", { action: "default", force: b.agent.isTest ? b.agent.label : undefined })} className="rounded-md border border-line px-2 py-0.5 text-xs font-medium text-bad hover:bg-surface">
                        {b.agent.isTest ? "Default (test)" : "Default overdue"}
                      </button>
                    </div>
                  ) : st ? (
                    <span className={`${tag} ${st === "paid" ? "bg-ok-soft text-ok" : "bg-bad-soft text-bad"}`}>{st === "paid" ? "Repaid · limit raised" : "Defaulted · subname pruned"}</span>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <span className={`${tag} bg-warn-soft text-warn`}>402 · <Hbar n={b.total} /></span>
                      <button onClick={() => setPaid({ ...paid, [b.agent.label]: "paid" })} className="rounded-md border border-line px-2 py-0.5 text-xs font-medium hover:bg-surface">
                        Repaid
                      </button>
                      <button onClick={() => setPaid({ ...paid, [b.agent.label]: "defaulted" })} className="rounded-md border border-line px-2 py-0.5 text-xs font-medium text-bad hover:bg-surface">
                        Default
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
            {bills.length === 0 && circleReport && circleReport.members.map((m) => {
              const agent = resolveCircleAgent(m.address, snapshot.agents, circle?.members) ?? findIn(snapshot.agents, "agent")!;
              const toneClass = m.status === 200 ? "bg-ok-soft text-ok" : m.status === 409 ? "bg-bad-soft text-bad" : "bg-warn-soft text-warn";
              return (
                <li key={m.address} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <Avatar agent={agent} size={36} />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium">{agent.isSelf && agent.hederaAccount !== circle?.members.find((x) => x.address.toLowerCase() === m.address.toLowerCase())?.hederaAccount ? shortAddress(m.address) : agent.name}</div>
                    <div className="text-xs text-muted">
                      circle #{circleReport.epoch} · owes {formatUsdUnits(m.owes)} mUSD · owed {formatUsdUnits(m.owed)} mUSD · net {formatUsdUnits(m.netPosition)} mUSD
                    </div>
                  </div>
                  <span className={`${tag} ${toneClass}`}>{m.status}</span>
                </li>
              );
            })}
          </ul>
          {closed && <p className="border-t border-line px-4 py-3 text-xs text-muted">GET /api/credit/bill/:label now answers 402. Repayments are verified on the mirror node before they are marked repaid.</p>}
        </section>

        <section className="rounded-2xl border border-line bg-panel p-4">
          <h2 className="text-base font-semibold">Adaptive pricing</h2>
          <p className="text-xs text-muted">Below {LOW} HBAR the agent raises its fee and tightens new limits.</p>
          <Gauge value={balance} />
          {!live && <input type="range" min={0} max={100} step={0.5} value={balance} onChange={(e) => setBalance(Number(e.target.value))} className="w-full accent-[var(--accent)]" aria-label="x407 balance" />}
          <div className="mt-2 flex justify-center">
            <span className={`${tag} ${low ? "bg-warn-soft text-warn" : "bg-ok-soft text-ok"}`}>{low ? "Conserve mode: fee 1.5 HBAR, new limits tightened" : "Healthy: fee 1 HBAR, limits may grow"}</span>
          </div>
        </section>
      </div>
    </div>
  );
}
