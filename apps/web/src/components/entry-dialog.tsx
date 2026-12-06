"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { findIn, isOnChainTx } from "@/lib/data/types";
import { hashscan, type Agent, type EntryType, type LedgerEntry } from "@/lib/mock";
import { useData } from "./data";
import { Icon, type IconName } from "./icons";
import { Avatar, Hbar } from "./ui";

export const kind: Record<EntryType, { icon: IconName; tone: string; title: string }> = {
  loan: { icon: "arrow", tone: "text-accent", title: "Loan" },
  repay: { icon: "check", tone: "text-ok", title: "Repayment" },
  default: { icon: "alert", tone: "text-bad", title: "Default" },
  input: { icon: "bolt", tone: "text-warn", title: "Input cost" },
  decision: { icon: "x", tone: "text-bad", title: "Decision" },
  score: { icon: "chevron", tone: "text-accent", title: "Score update" },
  register: { icon: "plus", tone: "text-muted", title: "Registration" },
  epoch: { icon: "swap", tone: "text-accent", title: "Circle epoch" },
  appraisal: { icon: "search", tone: "text-accent", title: "Price appraisal" },
  access: { icon: "bolt", tone: "text-accent", title: "Broker access" },
};

const TINYBAR = 100_000_000;

// Mock mode illustrates the message shape; live mode shows the message read from the mirror node.
function hcsMessage(e: LedgerEntry, agents: Agent[]) {
  const b = e.borrower ? findIn(agents, e.borrower) : undefined;
  const p = e.provider ? findIn(agents, e.provider) : undefined;
  return {
    v: 1,
    type: e.type,
    stream: e.stream,
    epoch: e.epoch,
    ...(b && { borrower: { label: b.label, account: b.hederaAccount, team: b.team } }),
    ...(p && { provider: { account: p.hederaAccount, team: p.team } }),
    ...(e.amount && { amountTinybar: Math.round(e.amount * TINYBAR) }),
    ...(e.fee && { feeTinybar: Math.round(e.fee * TINYBAR) }),
    ...(e.origin && { origin: e.origin }),
    ...(e.reason && { reason: e.reason }),
    txId: e.txId,
    ts: e.ts,
  };
}

function Party({ role, label }: { role: string; label?: string }) {
  const { agents } = useData();
  const a = findIn(agents, label ?? "agent");
  if (!a) return null;
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl border border-line p-3">
      <Avatar agent={a} size={34} />
      <div className="min-w-0">
        <div className="text-[11px] text-muted">{role}</div>
        <div className="truncate text-sm font-medium">{a.isSelf ? "x407" : a.name}</div>
        <div className="font-mono text-[11px] text-muted">{a.hederaAccount}</div>
      </div>
    </div>
  );
}

export function EntryDialog({ entry, onClose }: { entry: LedgerEntry | null; onClose: () => void }) {
  const { agents, hcsTopic, messages } = useData();
  const ref = useRef<HTMLDialogElement>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (entry && !d.open) d.showModal();
    if (!entry && d.open) d.close();
  }, [entry]);

  const json = entry ? JSON.stringify(messages?.[entry.id] ?? hcsMessage(entry, agents), null, 2) : "";

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(json);
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch {
      setCopied(false);
    }
  };

  const k = entry ? kind[entry.type] : null;
  const systemEntry = entry?.type === "epoch" || entry?.type === "appraisal" || entry?.type === "access";
  const fromLabel = entry?.type === "input" || systemEntry ? undefined : entry?.borrower;
  const fromRole = entry?.type === "loan" ? "Borrower" : entry?.type === "repay" ? "Paid by" : entry?.type === "input" ? "Paid by" : entry?.type === "epoch" ? "Circle" : entry?.type === "appraisal" ? "Appraiser" : entry?.type === "access" ? "Broker" : "Agent";
  const toLabel = entry?.provider;
  const toRole = entry?.type === "input" ? "Seller" : "Provider paid";

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="listing-dialog m-auto max-h-[90dvh] w-[min(560px,calc(100vw-2rem))] overflow-hidden rounded-3xl border border-line bg-panel p-0 text-fg shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-sm"
    >
      {entry && k && (
        <div className="max-h-[90dvh] overflow-y-auto p-6">
          <div className="flex items-start gap-3">
            <span className={`grid size-11 shrink-0 place-items-center rounded-full bg-surface ${k.tone}`}>
              <Icon name={k.icon} className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-xs text-muted">
                HCS message · epoch {entry.epoch}
              </div>
              <h2 className="text-xl font-semibold">{k.title}</h2>
            </div>
            <button onClick={onClose} className="grid size-8 shrink-0 place-items-center rounded-full bg-surface hover:brightness-110" aria-label="Close">
              <Icon name="x" className="size-4" />
            </button>
          </div>

          {entry.amount > 0 && (
            <div className="mt-5 flex flex-wrap items-baseline gap-3">
              <span className={`text-3xl font-semibold tabular-nums ${entry.type === "repay" ? "text-ok" : entry.type === "default" || entry.type === "input" ? "text-bad" : ""}`}>
                <Hbar n={entry.amount} />
              </span>
              {entry.fee ? (
                <span className="rounded-full bg-ok-soft px-2.5 py-0.5 text-sm font-medium text-ok">
                  <Hbar n={entry.fee} sign="+" /> fee
                </span>
              ) : null}
            </div>
          )}

          {entry.reason && <p className="mt-4 rounded-xl bg-surface-2 px-4 py-3 text-sm">{entry.reason}</p>}

          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
            <Party role={fromRole} label={fromLabel} />
            {toLabel && (
              <>
                <Icon name="arrow" className="size-4 shrink-0 rotate-90 self-center text-muted sm:rotate-0" />
                <Party role={toRole} label={toLabel} />
              </>
            )}
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              ["Stream", entry.stream],
              ["Epoch", String(entry.epoch)],
              ["Origin", entry.origin ?? "—"],
              ["Time", `${entry.ts.slice(0, 16).replace("T", " ")} UTC`],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl bg-surface-2 p-3">
                <div className="text-[11px] text-muted">{label}</div>
                <div className={`mt-0.5 truncate text-xs font-medium ${label === "Stream" && value === "external-revenue" ? "text-ok" : ""}`}>{value}</div>
              </div>
            ))}
          </div>

          <div className="mt-4 rounded-xl border border-line p-3">
            <div className="text-[11px] text-muted">Transaction ID</div>
            <div className="mt-1 font-mono text-xs break-all">{entry.txId || "No separate transaction"}</div>
            <div className="mt-3 flex flex-wrap gap-2">
              {isOnChainTx(entry.txId) && <a href={hashscan(entry.txId)} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-full bg-fg px-3.5 text-xs font-medium text-bg hover:brightness-110">
                View on HashScan <Icon name="external" className="size-3.5" />
              </a>}
              <a href={`https://hashscan.io/testnet/topic/${hcsTopic}`} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line px-3.5 text-xs font-medium hover:bg-surface">
                HCS topic {hcsTopic}
              </a>
            </div>
          </div>

          <div className="mt-4">
            <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium tracking-wide text-muted uppercase">
              HCS message
              <button onClick={copy} className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 normal-case hover:bg-surface">
                <Icon name={copied ? "check" : "copy"} className="size-3" /> {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <pre className="overflow-x-auto rounded-xl bg-fg p-3 font-code text-[11px] leading-relaxed text-bg">{json}</pre>
          </div>

          {entry.borrower && (
            <div className="mt-5 flex justify-end border-t border-line pt-4">
              <Link href={`/agent/${entry.borrower}`} onClick={onClose} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-line px-4 text-sm font-medium hover:bg-surface">
                Open {entry.borrower} <Icon name="arrow" className="size-4" />
              </Link>
            </div>
          )}
        </div>
      )}
    </dialog>
  );
}
