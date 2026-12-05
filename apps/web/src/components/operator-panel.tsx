"use client";

import { useState } from "react";
import { review } from "@/lib/credit";
import { agents, decisions, epoch, FEE_PER_LOAN, ledger, x407Balance } from "@/lib/mock";
import { Icon } from "./icons";
import { hbar } from "./ui";

const bills = agents
  .filter((a) => !a.isSelf)
  .map((a) => {
    const loans = ledger.filter((e) => e.type === "loan" && e.epoch === epoch.id && e.borrower === a.label);
    const principal = loans.reduce((s, e) => s + e.amount, 0);
    return { agent: a, count: loans.length, principal, total: principal + loans.length * FEE_PER_LOAN };
  })
  .filter((b) => b.count > 0);

export function OperatorPanel() {
  const [closed, setClosed] = useState(false);
  const [paid, setPaid] = useState<Record<string, "paid" | "defaulted">>({});
  const [verdicts, setVerdicts] = useState<Record<string, "approved" | "rejected">>({});
  const [balance, setBalance] = useState(x407Balance);
  const low = balance < 20;

  return (
    <div className="grid gap-6 px-4 sm:px-6 lg:grid-cols-2">
      <section className="rounded-3xl border border-line p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-semibold">Epoch {epoch.id}</h2>
            <p className="text-sm text-muted">Jatuh tempo {new Date(epoch.dueAt).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })} WIB</p>
          </div>
          <button
            onClick={() => setClosed(true)}
            disabled={closed}
            className="rounded-full bg-fg px-4 py-2 text-sm font-semibold text-bg transition hover:brightness-110 disabled:opacity-40"
          >
            {closed ? "Epoch ditutup" : "Tutup epoch"}
          </button>
        </div>
        <ul className="mt-4 divide-y divide-line">
          {bills.map((b) => {
            const st = paid[b.agent.label];
            return (
              <li key={b.agent.label} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div>
                  <div className="font-mono text-sm">{b.agent.name}</div>
                  <div className="text-xs text-muted">
                    {b.count} pinjaman · pokok {hbar(b.principal)} + fee {hbar(b.count * FEE_PER_LOAN)}
                  </div>
                </div>
                {!closed ? (
                  <span className="text-sm tabular-nums text-muted">{hbar(b.total)}</span>
                ) : st ? (
                  <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${st === "paid" ? "bg-ok-soft text-ok" : "bg-bad-soft text-bad"}`}>
                    {st === "paid" ? "lunas, limit +25%" : "defaulted, limit 0, subname dicabut"}
                  </span>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <span className="mr-1 rounded-full bg-warn-soft px-2.5 py-1 font-mono text-xs text-warn">402 · {hbar(b.total)}</span>
                    <button onClick={() => setPaid({ ...paid, [b.agent.label]: "paid" })} className="rounded-full bg-surface px-3 py-1 text-xs font-medium hover:brightness-95">
                      Lunas
                    </button>
                    <button onClick={() => setPaid({ ...paid, [b.agent.label]: "defaulted" })} className="rounded-full bg-surface px-3 py-1 text-xs font-medium text-bad hover:brightness-95">
                      Gagal bayar
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {closed && <p className="mt-2 text-xs text-muted">GET /credit/bill/:label menjawab 402. Pelunasan dicek di mirror node sebelum ditandai lunas.</p>}
      </section>

      <section className="rounded-3xl border border-line p-5">
        <h2 className="font-semibold">Usulan batas dari LLM</h2>
        <p className="text-sm text-muted">Guardrail: maks 20 ℏ, naik maks 50% per epoch, di atas 10 ℏ butuh persetujuan.</p>
        <ul className="mt-4 space-y-3">
          {decisions.map((d) => {
            const r = review(d.currentLimit, d.proposal.limit);
            const v = verdicts[d.id];
            return (
              <li key={d.id} className="rounded-2xl bg-surface-2 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-sm">{d.borrower}.credit.x407.eth</span>
                  <span className="text-sm tabular-nums">
                    {hbar(d.currentLimit)} → <b>{hbar(d.proposal.limit)}</b>
                  </span>
                </div>
                <p className="mt-1 text-xs text-muted">“{d.proposal.reason}”</p>
                <div className="mt-3 flex items-center gap-2">
                  {r === "rejected" && <span className="rounded-full bg-bad-soft px-2.5 py-1 text-xs font-medium text-bad">Ditolak guardrail</span>}
                  {r === "auto" && <span className="rounded-full bg-ok-soft px-2.5 py-1 text-xs font-medium text-ok">Diterapkan otomatis</span>}
                  {r === "needs-approval" &&
                    (v ? (
                      <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${v === "approved" ? "bg-ok-soft text-ok" : "bg-bad-soft text-bad"}`}>{v === "approved" ? "Disetujui operator" : "Ditolak operator"}</span>
                    ) : (
                      <>
                        <button onClick={() => setVerdicts({ ...verdicts, [d.id]: "approved" })} className="inline-flex items-center gap-1 rounded-full bg-fg px-3 py-1 text-xs font-medium text-bg">
                          <Icon name="check" className="size-3" /> Setujui
                        </button>
                        <button onClick={() => setVerdicts({ ...verdicts, [d.id]: "rejected" })} className="inline-flex items-center gap-1 rounded-full bg-surface px-3 py-1 text-xs font-medium">
                          <Icon name="x" className="size-3" /> Tolak
                        </button>
                      </>
                    ))}
                  <span className="ml-auto text-[11px] text-muted">dicatat ke HCS</span>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="rounded-3xl border border-line p-5 lg:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold">Adaptive pricing</h2>
            <p className="text-sm text-muted">Geser saldo untuk melihat reaksi agent.</p>
          </div>
          <span className={`rounded-full px-3 py-1 text-sm font-medium ${low ? "bg-warn-soft text-warn" : "bg-ok-soft text-ok"}`}>
            {low ? "Mode hemat: fee 1.5 ℏ, batas baru diperketat" : "Sehat: fee 1 ℏ, batas boleh naik"}
          </span>
        </div>
        <input type="range" min={0} max={100} step={0.5} value={balance} onChange={(e) => setBalance(Number(e.target.value))} className="mt-4 w-full accent-[var(--accent)]" aria-label="Saldo x407" />
        <div className="flex justify-between text-xs text-muted tabular-nums">
          <span>0 ℏ</span>
          <span className="font-medium text-fg">saldo {hbar(balance)}</span>
          <span>100 ℏ</span>
        </div>
      </section>
    </div>
  );
}
