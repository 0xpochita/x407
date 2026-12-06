import Image from "next/image";
import { Fragment } from "react";
import { isOnChainTx } from "@/lib/data/types";
import { formatHbar } from "@/lib/format";
import { hashscan, type Agent, type Status } from "@/lib/mock";
import { HederaLogo } from "./brand";
import { Icon } from "./icons";

export const hbar = (n: number) => formatHbar(n);

export function Hbar({ n, sign = "" }: { n: number; sign?: string }) {
  return (
    <span className="inline-flex items-center gap-[0.3em] whitespace-nowrap">
      <HederaLogo className="size-[0.9em] shrink-0" />
      <span>{formatHbar(n, sign)}</span>
    </span>
  );
}

export const shortTx = (tx: string) => {
  if (tx.startsWith("0x") && tx.length > 12) return `${tx.slice(0, 6)}…${tx.slice(-4)}`;
  const [acc, ts] = tx.split("@");
  return `${acc}@${ts.slice(0, 6)}…`;
};

const MASCOTS = new Set(["agent", "nimbus", "lumen", "quill", "atlas", "test"]);

export function Avatar({ agent, size = 32 }: { agent: Agent; size?: number }) {
  return (
    <Image
      src={`/mascots/${MASCOTS.has(agent.label) ? agent.label : "agent"}.webp`}
      alt=""
      width={size}
      height={size}
      className={`shrink-0 object-contain drop-shadow-sm ${agent.status === "defaulted" ? "opacity-80" : ""}`}
    />
  );
}

export function StatusDot({ status }: { status: Status }) {
  return <span className={`size-2 shrink-0 rounded-full ${status === "active" ? "bg-ok" : "bg-bad"}`} aria-label={status} />;
}

/**
 * Two different statuses exist: the credit layer (ENS `credit.status`, active/defaulted)
 * and the circle membership on chain (Active/Suspended/Pending). `source` names which one
 * the pill shows so the two are never mixed up.
 */
export function StatusPill({ status, test, source, hint, label }: { status: Status; test?: boolean; source?: "credit" | "circle"; hint?: string; label?: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      <span title={hint} className={`rounded-md px-1.5 py-0.5 text-[11px] font-medium ${status === "active" ? "bg-ok-soft text-ok" : "bg-bad-soft text-bad"}`}>
        {source ? `${source}: ${label ?? status}` : (label ?? status)}
      </span>
      {test && <span className="rounded-md bg-surface px-1.5 py-0.5 text-[11px] font-medium text-muted">TEST</span>}
    </span>
  );
}

export function Chip({ children, dot, mono = true }: { children: React.ReactNode; dot?: string; mono?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-md border border-line bg-panel px-2 py-1 text-[11px] text-muted ${mono ? "font-mono" : ""}`}>
      {dot && <span className={`size-1.5 rounded-full ${dot}`} />}
      {children}
    </span>
  );
}

export function TxLink({ tx }: { tx: string }) {
  // Messages without a transaction and stub ids are never shown as on-chain proof.
  if (!isOnChainTx(tx)) return <span className="font-mono text-[11px] text-muted">{tx ? "stub, not on-chain" : "HCS message"}</span>;
  return (
    <a href={hashscan(tx)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-[11px] text-muted underline-offset-2 hover:text-fg hover:underline">
      {shortTx(tx)}
      <Icon name="external" className="size-3" />
    </a>
  );
}

export function Stat({ label, value, tone }: { label: string; value: React.ReactNode; tone?: "ok" | "bad" | "accent" }) {
  const color = tone === "ok" ? "text-ok" : tone === "bad" ? "text-bad" : tone === "accent" ? "text-accent" : "";
  return (
    <div className="rounded-xl border border-line bg-panel p-3">
      <div className="text-[11px] text-muted">{label}</div>
      <div className={`mt-0.5 text-lg font-semibold tabular-nums ${color}`}>{value}</div>
    </div>
  );
}

export function TopBar({ crumbs, children }: { crumbs: string[]; children?: React.ReactNode }) {
  return (
    <div className="flex min-h-12 flex-wrap items-center justify-between gap-2 border-b border-line bg-panel px-4 py-2">
      <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-sm">
        {crumbs.map((c, i) => (
          <Fragment key={c}>
            {i > 0 && <span className="text-muted">/</span>}
            <span className={`truncate ${i === crumbs.length - 1 ? "font-medium" : "text-muted"}`}>{c}</span>
          </Fragment>
        ))}
      </nav>
      <div className="flex flex-wrap items-center gap-1.5">{children}</div>
    </div>
  );
}

export function PageHead({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <>
      <TopBar crumbs={["x407", "credit.x407.eth", title]}>{children}</TopBar>
      <header className="px-4 pt-6 pb-4 sm:px-6">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {sub && <p className="mt-1 max-w-2xl text-sm text-muted">{sub}</p>}
      </header>
    </>
  );
}

export function Panel({ title, sub, children, className = "" }: { title?: string; sub?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-line bg-panel ${className}`}>
      {title && (
        <div className="border-b border-line px-4 py-3">
          <h2 className="text-sm font-semibold">{title}</h2>
          {sub && <p className="mt-0.5 text-xs text-muted">{sub}</p>}
        </div>
      )}
      {children}
    </section>
  );
}
