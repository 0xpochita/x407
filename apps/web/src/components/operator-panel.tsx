"use client";

import { useState } from "react";
import { review } from "@/lib/credit";
import { agents, decisions, epoch, FEE_PER_LOAN, ledger, x407Balance } from "@/lib/mock";
import { Icon } from "./icons";
import { hbar, Panel } from "./ui";

const bills = agents
  .filter((a) => !a.isSelf)
  .map((a) => {
    const loans = ledger.filter((e) => e.type === "loan" && e.epoch === epoch.id && e.borrower === a.label);
    const principal = loans.reduce((s, e) => s + e.amount, 0);
    return { agent: a, count: loans.length, principal, total: principal + loans.length * FEE_PER_LOAN };
  })
  .filter((b) => b.count > 0);

const tag = "rounded-md px-2 py-0.5 text-[11px] font-medium";

export function OperatorPanel() {
  const [closed, setClosed] = useState(false);
  const [paid, setPaid] = useState<Record<string, "paid" | "defaulted">>({});
  const [verdicts, setVerdicts] = useState<Record<string, "approved" | "rejected">>({});
  const [balance, setBalance] = useState(x407Balance);
  const low = balance < 20;

  return (
    <div className="grid gap-3 px-4 sm:px-6 lg:grid-cols-2">
      <Panel title={`Epoch ${epoch.id}`} sub={`Due ${new Date(epoch.dueAt).toUTCString().replace("GMT", "UTC")}`}>
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
          <span className="text-xs text-muted">{closed ? "Bills issued as 402 responses" : `${bills.length} borrowers with open loans`}</span>
          <button onClick={() => setClosed(true)} disabled={closed} className="rounded-lg bg-fg px-3 py-1.5 text-xs font-semibold text-bg transition hover:brightness-110 disabled:opacity-40">
            {closed ? "Epoch closed" : "Close epoch"}
          </button>
        </div>
        <ul className="divide-y divide-line">
          {bills.map((b) => {
            const st = paid[b.agent.label];
            return (
              <li key={b.agent.label} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <div>
                  <div className="font-mono text-sm">{b.agent.name}</div>
                  <div className="text-xs text-muted">
                    {b.count} loan{b.count > 1 ? "s" : ""} · principal {hbar(b.principal)} + fee {hbar(b.count * FEE_PER_LOAN)}
                  </div>
                </div>
                {!closed ? (
                  <span className="font-mono text-sm text-muted tabular-nums">{hbar(b.total)}</span>
                ) : st ? (
                  <span className={`${tag} ${st === "paid" ? "bg-ok-soft text-ok" : "bg-bad-soft text-bad"}`}>{st === "paid" ? "Repaid · limit +25%" : "Defaulted · limit 0 · subname pruned"}</span>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <span className={`${tag} mr-1 bg-warn-soft font-mono text-warn`}>402 · {hbar(b.total)}</span>
                    <button onClick={() => setPaid({ ...paid, [b.agent.label]: "paid" })} className="rounded-md border border-line px-2 py-0.5 text-xs font-medium hover:bg-surface">
                      Mark repaid
                    </button>
                    <button onClick={() => setPaid({ ...paid, [b.agent.label]: "defaulted" })} className="rounded-md border border-line px-2 py-0.5 text-xs font-medium text-bad hover:bg-surface">
                      Mark default
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {closed && <p className="border-t border-line px-4 py-3 text-xs text-muted">GET /credit/bill/:label now answers 402. Repayments are verified on the mirror node before they are marked repaid.</p>}
      </Panel>

      <Panel title="Limit proposals from the LLM" sub="Guardrails: max 20 ℏ, at most +50% per epoch, operator approval above 10 ℏ.">
        <ul className="divide-y divide-line">
          {decisions.map((d) => {
            const r = review(d.currentLimit, d.proposal.limit);
            const v = verdicts[d.id];
            return (
              <li key={d.id} className="px-4 py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-sm">{d.borrower}.credit.x407.eth</span>
                  <span className="font-mono text-sm tabular-nums">
                    {hbar(d.currentLimit)} → <b>{hbar(d.proposal.limit)}</b>
                  </span>
                </div>
                <p className="mt-1 text-xs text-muted">“{d.proposal.reason}”</p>
                <div className="mt-2 flex items-center gap-1.5">
                  {r === "rejected" && <span className={`${tag} bg-bad-soft text-bad`}>Blocked by guardrail</span>}
                  {r === "auto" && <span className={`${tag} bg-ok-soft text-ok`}>Applied automatically</span>}
                  {r === "needs-approval" &&
                    (v ? (
                      <span className={`${tag} ${v === "approved" ? "bg-ok-soft text-ok" : "bg-bad-soft text-bad"}`}>{v === "approved" ? "Approved by operator" : "Rejected by operator"}</span>
                    ) : (
                      <>
                        <button onClick={() => setVerdicts({ ...verdicts, [d.id]: "approved" })} className="inline-flex items-center gap-1 rounded-md bg-fg px-2 py-0.5 text-xs font-medium text-bg">
                          <Icon name="check" className="size-3" /> Approve
                        </button>
                        <button onClick={() => setVerdicts({ ...verdicts, [d.id]: "rejected" })} className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-0.5 text-xs font-medium">
                          <Icon name="x" className="size-3" /> Reject
                        </button>
                      </>
                    ))}
                  <span className="ml-auto font-mono text-[10px] text-muted">logged to HCS</span>
                </div>
              </li>
            );
          })}
        </ul>
      </Panel>

      <Panel title="Adaptive pricing" sub="Drag the balance to see how the agent reacts." className="lg:col-span-2">
        <div className="px-4 py-4">
          <div className="flex justify-end">
            <span className={`${tag} ${low ? "bg-warn-soft text-warn" : "bg-ok-soft text-ok"}`}>{low ? "Conserve mode: fee 1.5 ℏ, new limits tightened" : "Healthy: fee 1 ℏ, limits may grow"}</span>
          </div>
          <input type="range" min={0} max={100} step={0.5} value={balance} onChange={(e) => setBalance(Number(e.target.value))} className="mt-3 w-full accent-[var(--accent)]" aria-label="x407 balance" />
          <div className="flex justify-between font-mono text-[11px] text-muted tabular-nums">
            <span>0 ℏ</span>
            <span className="text-fg">balance {hbar(balance)}</span>
            <span>100 ℏ</span>
          </div>
        </div>
      </Panel>
    </div>
  );
}
