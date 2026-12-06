"use client";

import { useState } from "react";
import { findIn, isOnChainTx } from "@/lib/data/types";
import type { LedgerEntry, Stream } from "@/lib/mock";
import { useData } from "./data";
import { EntryDialog, kind } from "./entry-dialog";
import { Icon } from "./icons";
import { Avatar, TxLink, Hbar } from "./ui";

const filters: { id: Stream | "all"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "external-revenue", label: "External revenue" },
  { id: "internal-ledger", label: "Internal ledger" },
];


const sign = (type: string) => (type === "repay" ? "text-ok" : type === "input" || type === "default" ? "text-bad" : "");

function Party({ label }: { label?: string }) {
  const { agents } = useData();
  const a = findIn(agents, label ?? "agent");
  if (!a) return <span className="font-mono text-xs">{label}</span>;
  return (
    <span className="inline-flex items-center gap-1.5">
      <Avatar agent={a} size={20} />
      {a.isSelf ? "x407" : a.label}
    </span>
  );
}

export function LedgerTable() {
  const { ledger } = useData();
  const [f, setF] = useState<Stream | "all">("all");
  const [entry, setEntry] = useState<LedgerEntry | null>(null);
  const rows = ledger.filter((e) => f === "all" || e.stream === f).toReversed();

  const csv = () => {
    const head = "type,stream,epoch,borrower,provider,amount_hbar,fee_hbar,tx,hashscan";
    const body = rows.map((e) => [e.type, e.stream, e.epoch, e.borrower ?? "", e.provider ?? "", e.amount, e.fee ?? 0, e.txId, isOnChainTx(e.txId) ? `https://hashscan.io/testnet/transaction/${e.txId}` : ""].join(","));
    const url = URL.createObjectURL(new Blob([[head, ...body].join("\n")], { type: "text/csv" }));
    Object.assign(document.createElement("a"), { href: url, download: "x407-ledger.csv" }).click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-panel">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <div>
          <h2 className="text-base font-semibold">Transactions</h2>
          <p className="text-xs text-muted">{rows.length} HCS messages, newest first</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex gap-1">
            {filters.map((x) => (
              <button key={x.id} onClick={() => setF(x.id)} className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${f === x.id ? "bg-accent text-white" : "bg-surface text-muted hover:text-fg"}`}>
                {x.label}
              </button>
            ))}
          </div>
          <button onClick={csv} className="inline-flex items-center gap-1.5 rounded-full border border-line px-3.5 py-1.5 text-xs font-medium hover:bg-surface">
            <Icon name="external" className="size-3.5" /> Export CSV
          </button>
        </div>
      </div>
      <div className="overflow-x-auto px-3 pb-3">
        <table className="w-full min-w-[760px] text-sm">
          <thead className="text-left text-[11px] text-muted">
            <tr className="[&>th]:bg-surface-2 [&>th]:px-3 [&>th]:py-2.5 [&>th]:font-medium [&>th:first-child]:rounded-l-lg [&>th:last-child]:rounded-r-lg">
              <th>Type</th>
              <th>Parties</th>
              <th>Stream</th>
              <th>Epoch</th>
              <th className="text-right">Amount</th>
              <th className="text-right">Fee</th>
              <th>HashScan</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((e) => (
              <tr key={e.id} tabIndex={0} onClick={(ev) => !(ev.target as HTMLElement).closest("a") && setEntry(e)} onKeyDown={(ev) => ev.key === "Enter" && setEntry(e)} className="cursor-pointer align-middle outline-none hover:bg-surface-2 focus-visible:bg-surface-2">
                <td className="px-3 py-3">
                  <div className="flex items-center gap-2.5">
                    <span className={`grid size-8 shrink-0 place-items-center rounded-full bg-surface ${kind[e.type].tone}`}>
                      <Icon name={kind[e.type].icon} className="size-4" />
                    </span>
                    <div>
                      <div className="font-medium capitalize">{e.type}</div>
                      {e.reason && <div className="max-w-60 truncate text-xs text-muted">{e.reason}</div>}
                    </div>
                  </div>
                </td>
                <td className="px-3 py-3">
                  <div className="flex items-center gap-1.5 text-sm">
                    <Party label={e.borrower} />
                    {e.provider && (
                      <>
                        <Icon name="arrow" className="size-3 text-muted" />
                        <Party label={e.provider} />
                      </>
                    )}
                  </div>
                </td>
                <td className="px-3 py-3">
                  <span className={`rounded-full px-2 py-0.5 text-[11px] ${e.stream === "external-revenue" ? "bg-ok-soft text-ok" : "bg-surface text-muted"}`}>{e.stream}</span>
                </td>
                <td className="px-3 py-3 tabular-nums">{e.epoch}</td>
                <td className={`px-3 py-3 text-right font-medium tabular-nums ${sign(e.type)}`}>{e.amount ? <Hbar n={e.amount} /> : "–"}</td>
                <td className="px-3 py-3 text-right text-ok tabular-nums">{e.fee ? <Hbar n={e.fee} sign="+" /> : "–"}</td>
                <td className="px-3 py-3">
                  <TxLink tx={e.txId} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <EntryDialog entry={entry} onClose={() => setEntry(null)} />
    </section>
  );
}
