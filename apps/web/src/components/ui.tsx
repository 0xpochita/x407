import Link from "next/link";
import { hashscan, type Agent, type Status } from "@/lib/mock";
import { Icon } from "./icons";

export const hbar = (n: number) => `${+n.toFixed(2)} ℏ`;

export const shortTx = (tx: string) => {
  const [acc, ts] = tx.split("@");
  return `${acc}@${ts.slice(0, 6)}…`;
};

export function Avatar({ agent, size = 40 }: { agent: Agent; size?: number }) {
  return (
    <span
      className="grid shrink-0 place-items-center rounded-full font-semibold text-white uppercase"
      style={{ width: size, height: size, fontSize: size * 0.38, background: `linear-gradient(135deg, ${agent.hue[0]}, ${agent.hue[1]})` }}
      aria-hidden
    >
      {agent.label.slice(0, 2)}
    </span>
  );
}

export function StatusPill({ status, test }: { status: Status; test?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1">
      <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${status === "active" ? "bg-ok-soft text-ok" : "bg-bad-soft text-bad"}`}>{status}</span>
      {test && <span className="rounded-full bg-surface px-2.5 py-0.5 text-xs font-medium text-muted">TEST</span>}
    </span>
  );
}

export function TxLink({ tx }: { tx: string }) {
  return (
    <a href={hashscan(tx)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-xs text-muted underline-offset-2 hover:text-fg hover:underline">
      {shortTx(tx)}
      <Icon name="external" className="size-3" />
    </a>
  );
}

export function AgentLink({ agent }: { agent: Agent }) {
  return (
    <Link href={`/agent/${agent.label}`} className="font-medium hover:underline">
      {agent.name}
    </Link>
  );
}

export function Stat({ label, value, tone }: { label: string; value: string; tone?: "ok" | "bad" | "accent" }) {
  const color = tone === "ok" ? "text-ok" : tone === "bad" ? "text-bad" : tone === "accent" ? "text-accent" : "";
  return (
    <div className="rounded-2xl bg-surface-2 p-4">
      <div className="text-xs text-muted">{label}</div>
      <div className={`mt-1 text-2xl font-semibold tabular-nums ${color}`}>{value}</div>
    </div>
  );
}

export function PageHead({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4 px-4 pt-6 pb-4 sm:px-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>
        {sub && <p className="mt-1 max-w-2xl text-sm text-muted">{sub}</p>}
      </div>
      {children}
    </header>
  );
}
