import { LedgerTable } from "@/components/ledger-table";
import { Chip, hbar, PageHead, Stat } from "@/components/ui";
import { margin } from "@/lib/credit";
import { HCS_TOPIC, hcsFees, ledger, x407Balance } from "@/lib/mock";

export default function LedgerPage() {
  const m = margin(ledger, hcsFees);
  const lent = ledger.filter((e) => e.type === "loan" && e.stream === "external-revenue").reduce((s, e) => s + e.amount, 0);

  return (
    <div className="pb-10">
      <PageHead title="Ledger" sub="One HCS topic, two streams. Only fees paid by other teams' accounts count as revenue. The TEST agent writes to internal-ledger only.">
        <Chip>hcs {HCS_TOPIC}</Chip>
        <a href={`https://hashscan.io/testnet/topic/${HCS_TOPIC}`} target="_blank" rel="noreferrer" className="rounded-md border border-line px-2 py-1 text-xs font-medium hover:bg-surface">
          View topic on HashScan ↗
        </a>
      </PageHead>

      <div className="grid gap-3 px-4 sm:px-6 lg:grid-cols-[1.1fr_2fr]">
        <section className="flex flex-col justify-between rounded-xl border border-line bg-panel p-5">
          <div className="text-xs text-muted">Demo-period margin</div>
          <div className={`my-4 text-5xl font-semibold tabular-nums ${m.net >= 0 ? "text-ok" : "text-bad"}`}>{hbar(m.net)}</div>
          <dl className="space-y-1.5 text-sm">
            <div className="flex justify-between">
              <dt className="text-muted">External fees</dt>
              <dd className="tabular-nums">+ {hbar(m.fees)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted">Input costs (x402 + HCS)</dt>
              <dd className="tabular-nums">− {hbar(m.inputs)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted">Default losses</dt>
              <dd className="tabular-nums">− {hbar(m.losses)}</dd>
            </div>
          </dl>
        </section>
        <div className="grid grid-cols-2 content-start gap-3">
          <Stat label="x407 account balance" value={hbar(x407Balance)} />
          <Stat label="Principal lent" value={hbar(lent)} />
          <Stat label="Fee per loan" value="1 ℏ" tone="accent" />
          <Stat label="Max principal per borrower" value="20 ℏ" />
        </div>
      </div>

      <div className="mt-4 px-4 sm:px-6">
        <LedgerTable />
      </div>
    </div>
  );
}
