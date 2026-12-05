"use client";

import { useState } from "react";
import { ledger, type Stream } from "@/lib/mock";
import { hbar, TxLink } from "./ui";

const filters: { id: Stream | "all"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "external-revenue", label: "external-revenue" },
  { id: "internal-ledger", label: "internal-ledger" },
];

const sign = (type: string) => (type === "repay" ? "text-ok" : type === "input" || type === "default" ? "text-bad" : "");

export function LedgerTable() {
  const [f, setF] = useState<Stream | "all">("all");
  const rows = ledger.filter((e) => f === "all" || e.stream === f).toReversed();

  const csv = () => {
    const head = "type,stream,epoch,borrower,provider,amount_hbar,fee_hbar,tx,hashscan";
    const body = rows.map((e) => [e.type, e.stream, e.epoch, e.borrower ?? "", e.provider ?? "", e.amount, e.fee ?? 0, e.txId, `https://hashscan.io/testnet/transaction/${e.txId}`].join(","));
    const url = URL.createObjectURL(new Blob([[head, ...body].join("\n")], { type: "text/csv" }));
    Object.assign(document.createElement("a"), { href: url, download: "x407-ledger.csv" }).click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="overflow-hidden rounded-xl border border-line bg-panel">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
        <div className="flex gap-1.5">
          {filters.map((x) => (
            <button key={x.id} onClick={() => setF(x.id)} className={`rounded-md px-2.5 py-1 font-mono text-xs transition ${f === x.id ? "bg-fg text-bg" : "bg-surface text-muted hover:text-fg"}`}>
              {x.label}
            </button>
          ))}
        </div>
        <button onClick={csv} className="rounded-md border border-line px-2.5 py-1 text-xs font-medium hover:bg-surface">
          Export CSV
        </button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead className="bg-surface-2 text-left text-xs text-muted">
            <tr>
              <th className="px-4 py-2 font-medium">Type</th>
              <th className="px-4 py-2 font-medium">Stream</th>
              <th className="px-4 py-2 font-medium">Epoch</th>
              <th className="px-4 py-2 font-medium">Borrower → provider</th>
              <th className="px-4 py-2 text-right font-medium">Amount</th>
              <th className="px-4 py-2 text-right font-medium">Fee</th>
              <th className="px-4 py-2 font-medium">HashScan</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((e) => (
              <tr key={e.id} className="align-top">
                <td className="px-4 py-3">
                  <div className="font-medium">{e.type}</div>
                  {e.reason && <div className="max-w-56 text-xs text-muted">{e.reason}</div>}
                </td>
                <td className="px-4 py-3">
                  <span className={`rounded-full px-2 py-0.5 text-xs ${e.stream === "external-revenue" ? "bg-ok-soft text-ok" : "bg-surface text-muted"}`}>{e.stream}</span>
                </td>
                <td className="px-4 py-3 tabular-nums">{e.epoch}</td>
                <td className="px-4 py-3">
                  {e.borrower ?? "x407"}
                  {e.provider && ` → ${e.provider}`}
                </td>
                <td className={`px-4 py-3 text-right tabular-nums ${sign(e.type)}`}>{e.amount ? hbar(e.amount) : "–"}</td>
                <td className="px-4 py-3 text-right text-ok tabular-nums">{e.fee ? hbar(e.fee) : "–"}</td>
                <td className="px-4 py-3">
                  <TxLink tx={e.txId} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
