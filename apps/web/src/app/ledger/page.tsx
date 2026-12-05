import { LedgerTable } from "@/components/ledger-table";
import { hbar, PageHead, Stat } from "@/components/ui";
import { margin } from "@/lib/credit";
import { HCS_TOPIC, hcsFees, ledger, x407Balance } from "@/lib/mock";

export default function LedgerPage() {
  const m = margin(ledger, hcsFees);
  const lent = ledger.filter((e) => e.type === "loan" && e.stream === "external-revenue").reduce((s, e) => s + e.amount, 0);

  return (
    <main className="pb-10">
      <PageHead title="Ledger" sub={`Satu topik HCS (${HCS_TOPIC}), dua stream. Hanya fee dari akun tim lain yang dihitung pendapatan; agent TEST hanya menulis internal-ledger.`}>
        <a href={`https://hashscan.io/testnet/topic/${HCS_TOPIC}`} target="_blank" rel="noreferrer" className="rounded-full bg-surface px-4 py-2 text-sm font-medium hover:brightness-95">
          Topik di HashScan ↗
        </a>
      </PageHead>

      <div className="grid gap-4 px-4 sm:px-6 lg:grid-cols-[1.2fr_2fr]">
        <section className="flex flex-col justify-between rounded-3xl bg-fg p-6 text-bg">
          <div className="text-sm opacity-70">Margin periode demo</div>
          <div className={`my-6 text-6xl font-semibold tabular-nums ${m.net >= 0 ? "text-ok" : "text-bad"}`}>{hbar(m.net)}</div>
          <dl className="space-y-1.5 text-sm">
            <div className="flex justify-between">
              <dt className="opacity-70">Fee eksternal</dt>
              <dd className="tabular-nums">+ {hbar(m.fees)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="opacity-70">Biaya input (x402 + HCS)</dt>
              <dd className="tabular-nums">− {hbar(m.inputs)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="opacity-70">Kerugian gagal bayar</dt>
              <dd className="tabular-nums">− {hbar(m.losses)}</dd>
            </div>
          </dl>
        </section>
        <div className="grid grid-cols-2 gap-3 content-start">
          <Stat label="Saldo akun x407" value={hbar(x407Balance)} />
          <Stat label="Pokok disalurkan" value={hbar(lent)} />
          <Stat label="Fee per pinjaman" value="1 ℏ" tone="accent" />
          <Stat label="Pokok maks / peminjam" value="20 ℏ" />
        </div>
      </div>

      <div className="mt-6 px-4 sm:px-6">
        <LedgerTable />
      </div>
    </main>
  );
}
