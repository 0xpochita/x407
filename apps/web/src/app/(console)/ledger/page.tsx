import { Suspense } from "react";
import { LedgerTable } from "@/components/ledger-table";
import { Chip, PageHead, Hbar } from "@/components/ui";
import { margin } from "@/lib/credit";
import { getSnapshot } from "@/lib/data";
import type { LedgerEntry } from "@/lib/mock";

function Barcode({ ledger, color, match }: { ledger: LedgerEntry[]; color: string; match: (e: LedgerEntry) => boolean }) {
  const peak = Math.max(1, ...ledger.map((e) => e.amount + (e.fee ?? 0)));
  return (
    <div className="mt-4 flex h-12 items-end gap-[3px]" aria-hidden>
      {ledger.map((e) => {
        const on = match(e);
        return <span key={e.id} className="flex-1 rounded-sm" style={{ height: `${on ? Math.max(18, ((e.amount + (e.fee ?? 0)) / peak) * 100) : 14}%`, background: on ? color : "var(--line)", boxShadow: on ? `0 0 8px color-mix(in srgb, ${color} 50%, transparent)` : undefined }} />;
      })}
    </div>
  );
}

export default function LedgerPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted">Reading ENS and Hedera…</p>}>
      <Ledger />
    </Suspense>
  );
}

async function Ledger() {
  const { ledger, hcsFees, balance, hcsTopic, feeHbar } = await getSnapshot();
  const lent = ledger.filter((e) => e.type === "loan" && e.stream === "external-revenue").reduce((s, e) => s + e.amount, 0);
  // STATUS qa-fees: DIPERBAIKI 2026-12-05 | unit BELUM (dicek lokal terhadap data testnet) | E2E BELUM
  // Revenue and costs come from margin() so every page shows the same numbers; internal fees are never revenue.
  const m = margin(ledger, hcsFees);
  const internalFees = ledger.filter((e) => e.type === "repay" && e.stream === "internal-ledger").reduce((s, e) => s + (e.fee ?? 0), 0);
  const streams: { title: string; color: string; match: (e: LedgerEntry) => boolean; total: number; note: string }[] = [
    { title: "Fees earned", color: "var(--ok)", match: (e) => e.type === "repay" && e.stream === "external-revenue", total: m.fees, note: "repayments from other teams" },
    { title: "Principal lent", color: "var(--accent)", match: (e) => e.type === "loan" && e.stream === "external-revenue", total: lent, note: "paid to providers via x402" },
    { title: "Input costs", color: "var(--warn)", match: (e) => e.type === "input" && e.stream === "external-revenue", total: m.inputs, note: "risk scores + HCS fees" },
    { title: "Internal ledger", color: "var(--muted)", match: (e) => e.stream === "internal-ledger", total: ledger.filter((e) => e.stream === "internal-ledger" && e.type === "loan").reduce((s, e) => s + e.amount, 0), note: `TEST agent, never revenue${internalFees ? ` · internal fees ${+internalFees.toFixed(2)} HBAR` : ""}` },
  ];
  const gross = m.fees + m.inputs + m.losses || 1;
  const parts = [
    { label: "Fees", value: m.fees, color: "var(--ok)" },
    { label: "Input costs", value: m.inputs, color: "var(--warn)" },
    { label: "Default losses", value: m.losses, color: "var(--bad)" },
  ];

  return (
    <div className="pb-10">
      <PageHead title="Ledger" sub="One HCS topic, two streams. Only fees paid by other teams' accounts count as revenue. The TEST agent writes to internal-ledger only.">
        <Chip>hcs {hcsTopic}</Chip>
        <a href={`https://hashscan.io/testnet/topic/${hcsTopic}`} target="_blank" rel="noreferrer" className="rounded-md border border-line px-2 py-1 text-xs font-medium hover:bg-surface">
          View topic on HashScan ↗
        </a>
      </PageHead>

      <div className="px-4 sm:px-6">
        <section className="grid divide-line rounded-2xl border border-line bg-panel sm:grid-cols-2 sm:divide-x xl:grid-cols-4">
          {[
            { label: "Demo-period margin", value: <Hbar n={m.net} />, pill: m.net >= 0 ? "positive" : "negative", tone: m.net >= 0 ? "ok" : "bad" },
            { label: "x407 account balance", value: <Hbar n={balance} />, pill: "self-funded", tone: "muted" },
            { label: "Principal lent", value: <Hbar n={lent} />, pill: `${ledger.filter((e) => e.type === "loan" && e.stream === "external-revenue").length} loans`, tone: "muted" },
            { label: "Fee per loan", value: <Hbar n={feeHbar} />, pill: "max 20 HBAR / borrower", tone: "muted" },
          ].map((k) => (
            <div key={k.label} className="border-b border-line p-5 last:border-b-0 sm:border-b-0">
              <div className="text-xs text-muted">{k.label}</div>
              <div className="mt-2 flex items-center gap-2">
                <span className={`text-3xl font-semibold tabular-nums ${k.tone === "ok" ? "text-ok" : k.tone === "bad" ? "text-bad" : ""}`}>{k.value}</span>
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${k.tone === "ok" ? "bg-ok-soft text-ok" : k.tone === "bad" ? "bg-bad-soft text-bad" : "bg-surface text-muted"}`}>{k.pill}</span>
              </div>
            </div>
          ))}
        </section>

        <section className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {streams.map((s) => (
            <div key={s.title} className="rounded-2xl border border-line bg-panel p-4">
              <div className="flex items-center gap-2 text-xs text-muted">
                <span className="h-3 w-0.5 rounded-full" style={{ background: s.color }} />
                {s.title}
              </div>
              <div className="mt-1 text-xl font-semibold tabular-nums"><Hbar n={s.total} /></div>
              <Barcode ledger={ledger} color={s.color} match={s.match} />
              <div className="mt-2 text-[11px] text-muted">{s.note}</div>
            </div>
          ))}
        </section>

        <section className="mt-3 rounded-2xl border border-line bg-panel p-5">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <div className="text-xs text-muted">Where the margin comes from</div>
              <div className="mt-1 text-2xl font-semibold tabular-nums"><Hbar n={gross} /> gross flow</div>
            </div>
            <div className="flex gap-4 text-xs text-muted">
              {parts.map((p) => (
                <span key={p.label} className="flex items-center gap-1.5">
                  <span className="size-2 rounded-full" style={{ background: p.color }} /> {p.label}
                </span>
              ))}
            </div>
          </div>
          <div className="mt-5 flex gap-1.5">
            {parts
              .filter((p) => p.value > 0)
              .map((p) => {
                const pct = Math.round((p.value / gross) * 100);
                return (
                  <div key={p.label} style={{ flex: p.value }} className="min-w-12">
                    <div className="mb-2 border-l border-line pl-2 text-sm font-medium tabular-nums">{pct}%</div>
                    <div className="h-2 rounded-full" style={{ background: p.color }} />
                    <div className="mt-1.5 text-[11px] text-muted tabular-nums"><Hbar n={p.value} /></div>
                  </div>
                );
              })}
          </div>
        </section>

        <div className="mt-3">
          <LedgerTable />
        </div>
      </div>
    </div>
  );
}
