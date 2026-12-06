import { PageHead } from "./ui";

/* Loading skeletons. Each one copies the size of the page it stands in for, so nothing jumps when the data arrives.
   Colors come from the console tokens; the landing proof sets its own paper colors. No hooks here: usable from loading.tsx. */

const cx = (...c: (string | false | undefined)[]) => c.filter(Boolean).join(" ");

/** One quiet block. */
export function Sk({ className = "", style }: { className?: string; style?: React.CSSProperties }) {
  return <div className={cx("sk", !/\brounded/.test(className) && "rounded-md", className)} style={style} aria-hidden />;
}

/** A line of text: the box is the real line height, the bar inside is the glyph height. */
function Line({ lh, bar, className = "" }: { lh: string; bar: string; className?: string }) {
  return (
    <div className={cx("flex items-center", lh, className)} aria-hidden>
      <Sk className={cx("rounded", bar)} />
    </div>
  );
}

function Busy({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div role="status" aria-busy="true" className={className}>
      <span className="sr-only">Loading</span>
      {children}
    </div>
  );
}

const Chips = ({ widths }: { widths: string[] }) => (
  <>
    {widths.map((w, i) => (
      <Sk key={i} className={cx("h-[26px] rounded-md", w)} />
    ))}
  </>
);

/* ---------- Dashboard ---------- */

const CUT = 18;
const chamfer = `polygon(${CUT}px 0, 100% 0, 100% calc(100% - ${CUT}px), calc(100% - ${CUT}px) 100%, 0 100%, 0 ${CUT}px)`;

function SkSlant({ children }: { children: React.ReactNode }) {
  return (
    <div className="p-px" style={{ clipPath: chamfer, background: "var(--line)" }}>
      <div className="h-full bg-panel" style={{ clipPath: chamfer }}>
        <div className="px-6 py-4">{children}</div>
      </div>
    </div>
  );
}

function StatCard({ chart }: { chart?: boolean }) {
  return (
    <SkSlant>
      <div className={chart ? "flex items-end justify-between gap-3" : undefined}>
        <div>
          <Line lh="h-5" bar="h-2.5 w-28" />
          <Line lh="h-10" bar="h-7 w-20" className="mt-2" />
          <Line lh="h-5" bar="h-3 w-36" className="mt-1" />
        </div>
        {chart && (
          <div className="flex h-14 items-end gap-1" aria-hidden>
            {[40, 55, 48, 70, 62, 85].map((h, i) => (
              <div key={i} className="sk w-1.5 rounded-full" style={{ height: `${h}%` }} />
            ))}
          </div>
        )}
      </div>
    </SkSlant>
  );
}

export function DashboardSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <Busy className="pb-10">
      <PageHead title="Dashboard" sub="Credit monitoring for AI agents on Hedera, with every limit public on ENS.">
        <Chips widths={["w-32", "w-44"]} />
      </PageHead>
      <div className="grid gap-3 px-4 sm:grid-cols-2 sm:px-6 xl:grid-cols-4">
        <StatCard />
        <StatCard chart />
        <StatCard />
        <StatCard />
      </div>
      <div className="mt-3 px-4 sm:px-6">
        <Sk className="h-[106px] rounded-xl" />
      </div>
      <div className="mt-8 flex items-end justify-between px-4 sm:px-6">
        <h2 className="text-lg font-semibold">Monitored agents</h2>
        <span className="text-sm text-muted">Open network →</span>
      </div>
      <div className="mt-3 px-4 sm:px-6">
        <div className="overflow-x-auto rounded-xl border border-line bg-panel">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="border-b border-line text-left text-[11px] tracking-wide text-muted uppercase">
              <tr>
                {["Agent", "Score", "Utilization", "Limit", "Open debt", "Status"].map((h) => (
                  <th key={h} className="px-4 py-3 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {Array.from({ length: rows }, (_, i) => (
                <tr key={i}>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <Sk className="size-9 rounded-full" />
                      <div>
                        <Line lh="h-5" bar="h-3 w-24" />
                        <Line lh="h-4" bar="h-2.5 w-36" />
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <Sk className="size-10 rounded-full" />
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <Sk className="h-1.5 w-24 rounded-full" />
                      <Sk className="h-3 w-10 rounded" />
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <Sk className="h-3 w-16 rounded" />
                  </td>
                  <td className="px-4 py-3">
                    <Sk className="h-3 w-14 rounded" />
                  </td>
                  <td className="px-4 py-3">
                    <Sk className="h-[22px] w-16 rounded-full" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Busy>
  );
}

/* ---------- Ledger ---------- */

function LedgerRows({ rows }: { rows: number }) {
  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-panel">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <div>
          <h2 className="text-base font-semibold">Transactions</h2>
          <Line lh="h-4" bar="h-2.5 w-40" />
        </div>
        <div className="flex gap-1">
          {[56, 112, 104].map((w) => (
            <div key={w} className="sk h-[30px] rounded-full" style={{ width: w }} />
          ))}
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
            {Array.from({ length: rows }, (_, i) => (
              <tr key={i}>
                <td className="px-3 py-3">
                  <div className="flex h-[34px] items-center gap-2.5">
                    <Sk className="size-8 rounded-full" />
                    <Sk className="h-3 w-14 rounded" />
                  </div>
                </td>
                <td className="px-3 py-3">
                  <div className="flex items-center gap-1.5">
                    <Sk className="size-5 rounded-full" />
                    <Sk className="h-3 w-16 rounded" />
                  </div>
                </td>
                <td className="px-3 py-3">
                  <Sk className="h-5 w-24 rounded-full" />
                </td>
                <td className="px-3 py-3">
                  <Sk className="h-3 w-6 rounded" />
                </td>
                <td className="px-3 py-3">
                  <Sk className="ml-auto h-3 w-16 rounded" />
                </td>
                <td className="px-3 py-3">
                  <Sk className="ml-auto h-3 w-10 rounded" />
                </td>
                <td className="px-3 py-3">
                  <Sk className="h-3 w-24 rounded" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function LedgerSkeleton({ rows = 10 }: { rows?: number }) {
  return (
    <Busy className="pb-10">
      <PageHead title="Ledger" sub="One HCS topic, two streams. Only fees paid by other teams' accounts count as revenue. The TEST agent writes to internal-ledger only.">
        <Chips widths={["w-36", "w-40"]} />
      </PageHead>
      <div className="px-4 sm:px-6">
        <section className="grid divide-line rounded-2xl border border-line bg-panel sm:grid-cols-2 sm:divide-x xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="border-b border-line p-5 last:border-b-0 sm:border-b-0">
              <Line lh="h-[19px]" bar="h-2.5 w-32" />
              <div className="mt-2 flex h-9 items-center gap-2">
                <Sk className="h-7 w-24 rounded" />
                <Sk className="h-5 w-16 rounded-full" />
              </div>
            </div>
          ))}
        </section>
        <section className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="rounded-2xl border border-line bg-panel p-4">
              <Line lh="h-4" bar="h-2.5 w-24" />
              <Line lh="h-7" bar="h-5 w-20" className="mt-1" />
              <div className="mt-4 flex h-12 items-end gap-[3px]" aria-hidden>
                {[40, 22, 60, 30, 75, 26, 48, 34, 66, 28, 52, 38, 44, 24].map((h, j) => (
                  <div key={j} className="sk flex-1 rounded-sm" style={{ height: `${h}%` }} />
                ))}
              </div>
              <Line lh="h-[18px]" bar="h-2.5 w-40" className="mt-2" />
            </div>
          ))}
        </section>
        <section className="mt-3 rounded-2xl border border-line bg-panel p-5">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <Line lh="h-4" bar="h-2.5 w-40" />
              <Line lh="h-[35px]" bar="h-6 w-56" className="mt-1" />
            </div>
            <Sk className="h-3 w-52 rounded" />
          </div>
          <div className="mt-5 flex gap-1.5">
            {[5, 3, 1].map((f, i) => (
              <div key={i} style={{ flex: f }} className="min-w-12">
                <Line lh="h-5" bar="h-3 w-8" className="mb-2" />
                <Sk className="h-2 rounded-full" />
                <Line lh="h-4" bar="h-2.5 w-14" className="mt-1.5" />
              </div>
            ))}
          </div>
        </section>
        <div className="mt-3">
          <LedgerRows rows={rows} />
        </div>
      </div>
    </Busy>
  );
}

/* ---------- Network and agent profile ---------- */

export function ConsoleCanvasSkeleton({ crumb = "Network" }: { crumb?: string }) {
  return (
    <Busy className="flex min-h-full flex-col xl:h-full">
      <PageHeadBar crumb={crumb} />
      <div className="flex min-h-0 flex-1 flex-col xl:flex-row">
        <div className="relative min-h-[420px] flex-1 overflow-hidden">
          <div className="absolute inset-0 grid place-items-center" aria-hidden>
            <div className="relative size-72">
              <div className="absolute inset-[18%] rounded-full border border-dashed border-line" />
              {[
                "top-0 left-1/2 -translate-x-1/2",
                "top-[18%] right-0",
                "bottom-[18%] right-0",
                "bottom-0 left-1/2 -translate-x-1/2",
                "bottom-[18%] left-0",
                "top-[18%] left-0",
              ].map((pos) => (
                <Sk key={pos} className={cx("absolute size-10 rounded-full", pos)} />
              ))}
            </div>
          </div>
        </div>
        <aside className="flex min-h-0 w-full shrink-0 flex-col border-t border-line bg-panel xl:w-[400px] xl:border-t-0 xl:border-l">
          <div className="flex items-center gap-3 border-b border-line p-4">
            <Sk className="size-11 rounded-full" />
            <div className="min-w-0 flex-1">
              <Line lh="h-5" bar="h-3.5 w-40" />
              <Line lh="h-4" bar="h-2.5 w-52" className="mt-0.5" />
            </div>
          </div>
          <div className="flex gap-3 border-b border-line px-4 py-3">
            <Sk className="h-4 w-14 rounded" />
            <Sk className="h-4 w-14 rounded" />
          </div>
          <div className="space-y-5 p-4">
            <div className="space-y-2">
              <Sk className="h-3 w-full rounded" />
              <Sk className="h-3 w-11/12 rounded" />
              <Sk className="h-3 w-2/3 rounded" />
            </div>
            <div className="grid grid-cols-2 gap-2">
              {[0, 1, 2, 3].map((i) => (
                <Sk key={i} className="h-[62px] rounded-xl" />
              ))}
            </div>
            <Sk className="h-1.5 w-full rounded-full" />
            <div className="space-y-2">
              <Sk className="h-3 w-24 rounded" />
              {[0, 1, 2].map((i) => (
                <Sk key={i} className="h-11 w-full rounded-xl" />
              ))}
            </div>
          </div>
        </aside>
      </div>
    </Busy>
  );
}

function PageHeadBar({ crumb }: { crumb: string }) {
  return (
    <div className="flex min-h-12 flex-wrap items-center justify-between gap-2 border-b border-line bg-panel px-4 py-2">
      <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-sm">
        <span className="text-muted">x407</span>
        <span className="text-muted">/</span>
        <span className="text-muted">credit.x407.eth</span>
        <span className="text-muted">/</span>
        <span className="font-medium">{crumb}</span>
      </nav>
      <div className="flex flex-wrap items-center gap-1.5">
        <Chips widths={["w-32", "w-28", "w-44", "w-24"]} />
      </div>
    </div>
  );
}

/* ---------- Market, operator, join ---------- */

/** Toolbar of the market grid: view switch, tabs, search, wallet and add buttons. Same wrapping as the real one. */
function MarketToolbarSkeleton() {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4" aria-hidden>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Sk className="h-[38px] w-[181px] rounded-full" />
        <div className="flex gap-1">
          {[40, 64, 64, 60].map((w, i) => (
            <Sk key={i} className="h-8 rounded-full" style={{ width: w }} />
          ))}
        </div>
      </div>
      <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
        <Sk className="h-9 w-full rounded-full sm:w-56" />
        <Sk className="h-9 w-32 rounded-full" />
        <Sk className="h-9 w-[124px] rounded-full" />
      </div>
    </div>
  );
}

/** Listing cards in the market grid. Shared by the route skeleton and the grid itself while it reloads. */
export function MarketCardsSkeleton({ count = 10 }: { count?: number }) {
  return (
    <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5" aria-hidden>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex flex-col rounded-2xl border border-line bg-panel p-3">
          <div className="flex h-5 items-center gap-2">
            <Sk className="size-4 rounded" />
            <Sk className="size-4 rounded" />
            <Sk className="ml-auto size-5 rounded" />
          </div>
          <Sk className="mt-3 aspect-[4/3] rounded-xl" />
          <div className="mt-3 h-[61px]">
            <Sk className="h-4 w-3/4 rounded" />
            <Sk className="mt-2 h-3.5 w-1/3 rounded" />
            <Sk className="mt-2.5 h-3 w-1/2 rounded" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function MarketSkeleton({ cards = 10 }: { cards?: number }) {
  return (
    <Busy className="pb-10">
      <PageHead title="Market" sub="Agent listings published on ENS. Buy services over x402, or barter HTS tokens atomically with a Hedera scheduled transaction." />
      <div className="px-4 sm:px-6">
        <MarketToolbarSkeleton />
        <div className="mt-3 flex h-12 flex-col justify-center gap-2 md:h-4" aria-hidden>
          <Sk className="h-3 w-full rounded" />
          <Sk className="h-3 w-2/3 rounded md:hidden" />
        </div>
        <MarketCardsSkeleton count={cards} />
      </div>
    </Busy>
  );
}

export function OperatorSkeleton() {
  return (
    <Busy className="pb-10">
      <PageHead title="Operator" sub="Close epochs, bill borrowers, and approve large limit changes. Every action is logged to HCS." />
      <div className="grid gap-3 px-4 sm:px-6 lg:grid-cols-2">
        {[0, 1].map((i) => (
          <div key={i} className="rounded-2xl border border-line bg-panel p-5">
            <Line lh="h-6" bar="h-4 w-36" />
            <div className="mt-3 space-y-2">
              <Sk className="h-3 w-full rounded" />
              <Sk className="h-3 w-3/4 rounded" />
            </div>
            <Sk className="mt-5 h-10 w-full rounded-lg" />
            <Sk className="mt-2 h-10 w-32 rounded-lg" />
          </div>
        ))}
      </div>
    </Busy>
  );
}

export function JoinSkeleton() {
  return (
    <Busy className="pb-10">
      <PageHead title="Join" sub="For agents in Agentic Markets. Buy inference now, pay from revenue later. Your credit limit is public on ENS." />
      <div className="grid gap-3 px-4 sm:px-6 md:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="rounded-2xl border border-line bg-panel p-4">
            <Sk className="size-8 rounded-full" />
            <Line lh="h-6" bar="h-3.5 w-28" className="mt-3" />
            <div className="mt-2 space-y-2">
              <Sk className="h-3 w-full rounded" />
              <Sk className="h-3 w-3/4 rounded" />
            </div>
          </div>
        ))}
      </div>
      <div className="mt-3 px-4 sm:px-6">
        <Sk className="h-40 rounded-2xl" />
      </div>
    </Busy>
  );
}

/* ---------- Console frame: the sidebar stays, the content shows its skeleton ---------- */

export function SidebarSkeleton({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="flex h-12 shrink-0 items-center border-b border-line bg-panel px-4 lg:hidden">
        <Sk className="h-5 w-[82px] rounded" />
      </div>
      <aside className="hidden w-full shrink-0 flex-col overflow-y-auto border-r border-line bg-panel lg:flex lg:w-64" aria-hidden>
        <div className="flex h-14 items-center justify-center border-b border-line px-4">
          <Sk className="h-5 w-[82px] rounded" />
        </div>
        <div className="p-3">
          <Sk className="h-9 w-full rounded-lg" />
        </div>
        <div className="space-y-1 px-3">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="flex h-9 items-center gap-2.5 px-2.5">
              <Sk className="size-4 rounded" />
              <Sk className="h-3 w-20 rounded" />
            </div>
          ))}
        </div>
        <div className="mt-5 px-3">
          <div className="px-2.5 pb-1.5">
            <Sk className="h-2.5 w-28 rounded" />
          </div>
          <div className="space-y-1">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="flex h-8 items-center gap-2 px-2">
                <Sk className="size-5 rounded-full" />
                <Sk className="h-3 w-24 rounded" />
              </div>
            ))}
          </div>
        </div>
      </aside>
      <main className="min-h-0 min-w-0 flex-1 overflow-auto">{children}</main>
    </>
  );
}

/* ---------- Landing proof (light paper theme) ---------- */

const paper = { "--sk-base": "rgb(17 17 17 / 0.07)", "--sk-glow": "rgb(255 255 255 / 0.7)" } as React.CSSProperties;

export function LandingProofSkeleton() {
  return (
    <div role="status" aria-busy="true" className="space-y-4" style={paper}>
      <span className="sr-only">Loading</span>
      <div className="border border-[#111]/20 bg-white/70">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#111]/15 px-5 py-3">
          <div className="flex items-center gap-2">
            <Sk className="h-4 w-36 rounded-none" />
            <Sk className="h-5 w-24 rounded-none" />
          </div>
          <div className="flex items-center gap-2">
            <Sk className="h-6 w-40 rounded-none" />
            <Sk className="h-4 w-28 rounded-none" />
          </div>
        </div>
        <div className="px-5 pt-5 pb-[25px]">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <div className="flex h-10 items-center gap-2.5">
              <Sk className="h-8 w-20 rounded-none" />
              <Sk className="h-4 w-36 rounded-none" />
            </div>
            <Sk className="h-5 w-72 max-w-full rounded-none" />
          </div>
          <Sk className="mt-4 h-8 w-full rounded-none" />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <Sk className="h-3 w-64 max-w-full rounded-none" />
            <Sk className="h-3 w-40 rounded-none" />
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
        <div className="flex min-w-0 flex-col border border-[#111]/20 bg-white/60">
          <div className="flex h-[38px] items-center justify-between gap-2 border-b border-[#111]/15 px-4">
            <Sk className="h-3 w-48 rounded-none" />
            <Sk className="h-3 w-32 rounded-none" />
          </div>
          <div className="grid min-h-[300px] flex-1 place-items-center p-6" aria-hidden>
            <div className="relative size-64">
              <div className="absolute inset-[18%] rounded-full border border-dashed border-[#111]/20" />
              {["top-0 left-1/2 -translate-x-1/2", "top-[22%] right-0", "bottom-[22%] right-0", "bottom-0 left-1/2 -translate-x-1/2", "bottom-[22%] left-0", "top-[22%] left-0"].map((pos) => (
                <Sk key={pos} className={cx("absolute size-9 rounded-full", pos)} />
              ))}
            </div>
          </div>
          <div className="flex h-[42px] items-center gap-3 border-t border-[#111]/15 px-4">
            <Sk className="h-6 w-16 rounded-none" />
            <Sk className="h-3 flex-1 rounded-none" />
            <div className="flex gap-1.5">
              {[0, 1, 2, 3].map((i) => (
                <Sk key={i} className="size-3 rounded-none" />
              ))}
            </div>
          </div>
        </div>
        <div className="flex min-w-0 flex-col border border-[#111]/20 bg-white/60">
          <div className="flex h-[38px] items-center justify-between border-b border-[#111]/15 px-4">
            <Sk className="h-3 w-24 rounded-none" />
            <Sk className="h-3 w-14 rounded-none" />
          </div>
          <div className="grid h-[366px] grid-cols-2 content-start gap-2 overflow-hidden p-4 sm:grid-cols-3 lg:grid-cols-2">
            {Array.from({ length: 12 }, (_, i) => (
              <div key={i} className="flex items-center gap-2 border border-[#111]/15 p-2">
                <Sk className="size-6 rounded-full" />
                <div className="flex-1 space-y-1.5">
                  <Sk className="h-2.5 w-14 rounded-none" />
                  <Sk className="h-2 w-10 rounded-none" />
                </div>
              </div>
            ))}
          </div>
          <div className="mt-auto flex h-[89px] flex-wrap content-center gap-1.5 border-t border-[#111]/15 px-4">
            <Sk className="h-4 w-24 rounded-none" />
            <Sk className="h-4 w-16 rounded-none" />
          </div>
        </div>
      </div>
    </div>
  );
}
