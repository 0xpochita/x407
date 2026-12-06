import Link from "next/link";
import { Suspense } from "react";
import { HederaLogo } from "@/components/brand";
import { ResolveBox } from "@/components/resolve-box";
import { Avatar, Chip, PageHead, StatusPill, Hbar } from "@/components/ui";
import { margin } from "@/lib/credit";
import { getSnapshot } from "@/lib/data";
import type { Snapshot } from "@/lib/data/types";
import type { Agent } from "@/lib/mock";

const tone = (score: number) => (score >= 65 ? "var(--ok)" : score >= 50 ? "var(--accent)" : score >= 30 ? "var(--warn)" : "var(--bad)");

const ago = (ts: string, now: string) => {
  const m = Math.max(1, Math.round((Date.parse(now) - Date.parse(ts)) / 60000));
  return m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
};

function stats(a: Agent, { ledger, now }: Snapshot) {
  const mine = ledger.filter((e) => e.borrower === a.label || e.provider === a.label);
  const loans = mine.filter((e) => e.type === "loan" && e.borrower === a.label).length;
  const last = mine.at(-1);
  return { loans, last: last ? ago(last.ts, now) : "no activity" };
}

function Ring({ value }: { value: number }) {
  const r = 15;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 36 36" className="size-10" aria-label={`score ${value}`}>
      <circle cx="18" cy="18" r={r} fill="none" stroke="var(--line)" strokeWidth="3" />
      <circle cx="18" cy="18" r={r} fill="none" stroke={tone(value)} strokeWidth="3" strokeLinecap="round" strokeDasharray={`${(value / 100) * c} ${c}`} transform="rotate(-90 18 18)" />
      <text x="18" y="18" textAnchor="middle" dominantBaseline="central" className="fill-fg text-[10px] font-medium">
        {value}
      </text>
    </svg>
  );
}

const CUT = 18;
const chamfer = `polygon(${CUT}px 0, 100% 0, 100% calc(100% - ${CUT}px), calc(100% - ${CUT}px) 100%, 0 100%, 0 ${CUT}px)`;

function Slant({ children, accent, index, className = "" }: { children: React.ReactNode; accent: string; index: number; className?: string }) {
  return (
    <section className="group p-px transition-transform hover:-translate-y-0.5" style={{ clipPath: chamfer, background: `linear-gradient(135deg, ${accent}, var(--line) 40%, var(--line) 70%, ${accent})` }}>
      <div className="relative h-full bg-panel" style={{ clipPath: chamfer, backgroundImage: `radial-gradient(120% 80% at 0% 0%, color-mix(in srgb, ${accent} 12%, transparent), transparent 60%)` }}>
        <span className="absolute top-0 h-0.5 w-14 transition-all group-hover:w-24" style={{ left: CUT + 6, background: accent, boxShadow: `0 0 12px ${accent}` }} />
        <div className={`px-6 py-4 ${className}`}>{children}</div>
        <span className="absolute top-3 right-4 text-[10px] font-medium tracking-widest text-muted tabular-nums">{String(index).padStart(2, "0")}</span>
      </div>
    </section>
  );
}

function Bar({ value, color }: { value: number; color: string }) {
  return (
    <div className="h-1.5 w-24 overflow-hidden rounded-full bg-surface">
      <div className="h-full rounded-full" style={{ width: `${Math.min(100, value)}%`, background: color }} />
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted">Reading ENS and Hedera…</p>}>
      <Dashboard />
    </Suspense>
  );
}

async function Dashboard() {
  const snapshot = await getSnapshot();
  const { agents, avgScoreHistory, epoch, hcsFees, ledger, mode, circle } = snapshot;
  const borrowers = agents.filter((a) => !a.isSelf);
  const active = borrowers.filter((a) => a.status === "active").length;
  const avg = Math.round(borrowers.reduce((s, a) => s + a.score, 0) / (borrowers.length || 1));
  const delta = avg - avgScoreHistory[avgScoreHistory.length - 2];
  const outstanding = borrowers.reduce((s, a) => s + (a.status === "active" ? a.used : 0), 0);
  const capacity = borrowers.reduce((s, a) => s + a.limit, 0);
  const m = margin(ledger, hcsFees);
  const peak = Math.max(1, ...avgScoreHistory);

  return (
    <div className="pb-10">
      <PageHead title="Dashboard" sub="Credit monitoring for AI agents on Hedera, with every limit public on ENS.">
        <Chip>
          <HederaLogo className="size-3.5 text-fg" /> hedera:testnet
        </Chip>
        <Chip>credit epoch {epoch.id}{mode === "live" && circle?.overview ? ` · circle epoch ${circle.overview.currentEpoch} (${circle.overview.phase})` : ""}</Chip>
      </PageHead>

      <div className="grid gap-3 px-4 sm:grid-cols-2 sm:px-6 xl:grid-cols-4">
        <Slant accent="var(--accent)" index={1}>
          <div className="text-[11px] font-medium tracking-wide text-muted uppercase">Agents monitored</div>
          <div className="mt-2 text-4xl font-semibold tabular-nums">{borrowers.length}</div>
          <div className="mt-1 text-sm text-muted">{active} active · {borrowers.length - active} defaulted</div>
        </Slant>
        <Slant accent="#8b5cf6" index={2} className="flex items-end justify-between gap-3">
          <div>
            <div className="text-[11px] font-medium tracking-wide text-muted uppercase">Avg. credit score</div>
            <div className="mt-2 text-4xl font-semibold tabular-nums">{avg}</div>
            <div className={`mt-1 text-sm ${delta >= 0 ? "text-ok" : "text-bad"}`}>
              {delta >= 0 ? "+" : ""}
              {delta} from last epoch
            </div>
          </div>
          <div className="flex h-14 items-end gap-1" aria-hidden>
            {avgScoreHistory.map((v, i) => (
              <div key={i} className="w-1.5 rounded-full bg-line" style={{ height: `${(v / peak) * 100}%`, ...(i === avgScoreHistory.length - 1 && { background: "#8b5cf6", boxShadow: "0 0 10px #8b5cf6" }) }} />
            ))}
          </div>
        </Slant>
        <Slant accent="var(--warn)" index={3}>
          <div className="text-[11px] font-medium tracking-wide text-muted uppercase">Credit outstanding</div>
          <div className="mt-2 text-4xl font-semibold tabular-nums"><Hbar n={outstanding} /></div>
          <div className="mt-1 text-sm text-muted">of <Hbar n={capacity} /> in published limits</div>
        </Slant>
        <Slant accent="var(--ok)" index={4}>
          <div className="text-[11px] font-medium tracking-wide text-muted uppercase">Demo-period margin</div>
          <div className={`mt-2 text-4xl font-semibold tabular-nums ${m.net >= 0 ? "text-ok" : "text-bad"}`}><Hbar n={m.net} /></div>
          <div className="mt-1 text-sm text-muted">fees <Hbar n={m.fees} /> · costs <Hbar n={m.inputs} /></div>
        </Slant>
      </div>

      <div className="mt-3 px-4 sm:px-6">
        <ResolveBox />
      </div>

      <div className="mt-8 flex items-end justify-between px-4 sm:px-6">
        <h2 className="text-lg font-semibold">Monitored agents</h2>
        <Link href="/network" className="text-sm text-muted hover:text-fg">
          Open network →
        </Link>
      </div>

      <div className="mt-3 px-4 sm:px-6">
        <div className="overflow-x-auto rounded-xl border border-line bg-panel">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="border-b border-line text-left text-[11px] tracking-wide text-muted uppercase">
              <tr>
                <th className="px-4 py-3 font-medium">Agent</th>
                <th className="px-4 py-3 font-medium">Score</th>
                <th className="px-4 py-3 font-medium">Utilization</th>
                <th className="px-4 py-3 font-medium">Limit</th>
                <th className="px-4 py-3 font-medium">Open debt</th>
                <th className="px-4 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {borrowers.map((a) => {
                const s = stats(a, snapshot);
                const util = a.limit ? Math.round((a.used / a.limit) * 100) : 100;
                return (
                  <tr key={a.label} className="hover:bg-surface-2">
                    <td className="px-4 py-3">
                      <Link href={`/agent/${a.label}`} className="flex items-center gap-3">
                        <Avatar agent={a} size={36} />
                        <div>
                          <div className="font-medium">{a.name}</div>
                          <div className="text-xs text-muted">
                            {s.loans} loan{s.loans === 1 ? "" : "s"} · last {s.last}
                          </div>
                        </div>
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <Ring value={a.score} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <Bar value={util} color={util >= 100 ? "var(--bad)" : util >= 70 ? "var(--warn)" : "var(--ok)"} />
                        <span className="w-10 text-right tabular-nums">{util}%</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 tabular-nums"><Hbar n={a.limit} /></td>
                    <td className="px-4 py-3 tabular-nums"><Hbar n={a.used} /></td>
                    <td className="px-4 py-3">
                      <StatusPill status={a.status} test={a.isTest} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
