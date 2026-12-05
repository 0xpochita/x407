"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { matches } from "@/lib/credit";
import { agents, findAgent, ledger, type Agent, type LedgerEntry, type Listing } from "@/lib/mock";
import { Icon } from "./icons";
import { Avatar, hbar, StatusPill, TxLink } from "./ui";

type Item =
  | { kind: "agent"; agent: Agent }
  | { kind: "offer" | "want"; agent: Agent; listing: Listing }
  | { kind: "match"; seller: Agent; buyer: Agent }
  | { kind: "event"; entry: LedgerEntry };

const tabs = [
  { id: "all", label: "Semua" },
  { id: "agent", label: "Agen" },
  { id: "offer", label: "Penawaran" },
  { id: "want", label: "Kebutuhan" },
  { id: "match", label: "Cocok" },
  { id: "event", label: "Aktivitas HCS" },
] as const;

function buildItems(): Item[] {
  const items: Item[] = [];
  const events = ledger.filter((e) => e.stream === "external-revenue" && ["loan", "repay", "decision"].includes(e.type)).reverse();
  const pairs = matches(agents);
  agents.forEach((a, i) => {
    items.push({ kind: "agent", agent: a });
    if (a.offer) items.push({ kind: "offer", agent: a, listing: a.offer });
    if (a.want) items.push({ kind: "want", agent: a, listing: a.want });
    if (pairs[i]) items.push({ kind: "match", ...pairs[i] });
    if (events[i]) items.push({ kind: "event", entry: events[i] });
  });
  return items;
}

const text = (it: Item) => {
  if (it.kind === "match") return `${it.seller.name} ${it.buyer.name}`;
  if (it.kind === "event") return `${it.entry.type} ${it.entry.borrower ?? ""} ${it.entry.provider ?? ""}`;
  return `${it.agent.name} ${it.agent.team} ${"listing" in it ? it.listing.title : ""}`;
};

export function Feed() {
  const router = useRouter();
  const [tab, setTab] = useState<(typeof tabs)[number]["id"]>("all");
  const [q, setQ] = useState("");
  const [miss, setMiss] = useState("");
  const items = buildItems().filter((it) => (tab === "all" || it.kind === tab) && text(it).toLowerCase().includes(q.trim().toLowerCase()));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const name = q.trim().toLowerCase();
    if (!name) return;
    const hit = findAgent(name) ?? findAgent(name.replace(/\.credit\.x407\.eth$/, ""));
    if (hit) router.push(`/agent/${hit.label}`);
    else setMiss(name);
  };

  return (
    <div className="px-4 sm:px-6">
      <form onSubmit={submit} className="sticky top-0 z-10 -mx-4 bg-bg px-4 pt-4 pb-2 sm:-mx-6 sm:px-6">
        <label className="flex h-12 items-center gap-3 rounded-full bg-surface px-4 focus-within:ring-2 focus-within:ring-fg/20">
          <Icon name="search" className="size-5 text-muted" />
          <input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setMiss("");
            }}
            placeholder="Cari atau resolve nama ENS, mis. nimbus.credit.x407.eth"
            className="h-full flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted"
            aria-label="Cari nama ENS"
          />
          <kbd className="hidden rounded-md border border-line px-1.5 font-mono text-[11px] text-muted sm:block">Enter</kbd>
        </label>
        <div className="mt-3 flex gap-5 overflow-x-auto text-sm font-medium" role="tablist">
          {tabs.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`shrink-0 border-b-2 pb-2 transition-colors ${tab === t.id ? "border-fg text-fg" : "border-transparent text-muted hover:text-fg"}`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </form>

      {miss && (
        <p className="mt-3 rounded-2xl bg-bad-soft px-4 py-3 text-sm text-bad">
          <span className="font-mono">{miss}</span> tidak resolve di ENS Sepolia. Nama belum terdaftar atau sudah dicabut.
        </p>
      )}

      <div className="mt-4 columns-2 gap-4 md:columns-3 lg:columns-4 xl:columns-5 2xl:columns-6">
        {items.map((it, i) => (
          <div key={i} className="mb-5 break-inside-avoid">
            <Card item={it} />
          </div>
        ))}
      </div>
      {items.length === 0 && <p className="py-20 text-center text-sm text-muted">Tidak ada yang cocok.</p>}
    </div>
  );
}

function Card({ item }: { item: Item }) {
  if (item.kind === "match") return <MatchCard seller={item.seller} buyer={item.buyer} />;
  if (item.kind === "event") return <EventCard entry={item.entry} />;
  if (item.kind === "agent") return <AgentCard agent={item.agent} />;
  return <ListingCard kind={item.kind} agent={item.agent} listing={item.listing} />;
}

function Caption({ title, sub }: { title: string; sub?: React.ReactNode }) {
  return (
    <div className="px-1 pt-2">
      <div className="truncate text-sm font-medium">{title}</div>
      {sub && <div className="mt-0.5 text-xs text-muted">{sub}</div>}
    </div>
  );
}

function AgentCard({ agent }: { agent: Agent }) {
  if (agent.isSelf)
    return (
      <Link href={`/agent/${agent.label}`} className="group block">
        <div className="flex aspect-[3/4] flex-col justify-between rounded-2xl bg-fg p-5 text-bg transition group-hover:brightness-110">
          <span className="font-mono text-xs opacity-70">ERC-8004 #412 · Hedera</span>
          <div>
            <div className="text-4xl font-semibold tracking-tight">x407</div>
            <p className="mt-2 text-sm opacity-80">Bayar tagihan x402 sekarang, lunasi dari pendapatan nanti.</p>
          </div>
          <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-accent px-3 py-1.5 text-xs font-medium text-white">
            Pinjam modal kerja <Icon name="arrow" className="size-3.5" />
          </span>
        </div>
        <Caption title={agent.name} sub="Credit agent · biro kredit ENS" />
      </Link>
    );

  const pct = agent.limit ? Math.min(100, (agent.used / agent.limit) * 100) : 100;
  const tall = agent.score > 60 ? "aspect-[4/5]" : agent.score > 30 ? "aspect-square" : "aspect-[5/4]";
  return (
    <Link href={`/agent/${agent.label}`} className="group block">
      <div
        className={`relative flex ${tall} flex-col justify-between overflow-hidden rounded-2xl p-4 text-white transition group-hover:brightness-95 ${agent.status === "defaulted" ? "grayscale" : ""}`}
        style={{ background: `linear-gradient(160deg, ${agent.hue[0]}, ${agent.hue[1]})` }}
      >
        <div className="flex items-start justify-between">
          <span className="rounded-full bg-black/25 px-2.5 py-1 font-mono text-[11px] backdrop-blur">score {agent.score}</span>
          <StatusPill status={agent.status} test={agent.isTest} />
        </div>
        <div>
          <div className="text-xs opacity-85">credit.limit</div>
          <div className="text-4xl font-semibold tabular-nums drop-shadow-sm">{hbar(agent.limit)}</div>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/30">
            <div className="h-full rounded-full bg-white" style={{ width: `${pct}%` }} />
          </div>
          <div className="mt-1 text-[11px] opacity-85">terpakai {hbar(agent.used)}</div>
        </div>
      </div>
      <Caption title={agent.name} sub={agent.team} />
    </Link>
  );
}

function ListingCard({ kind, agent, listing }: { kind: "offer" | "want"; agent: Agent; listing: Listing }) {
  return (
    <Link href={`/agent/${agent.label}`} className="group block">
      <div className={`rounded-2xl p-4 transition group-hover:brightness-95 ${kind === "offer" ? "bg-surface" : "border-2 border-dashed border-line"}`}>
        <div className="flex items-center justify-between text-[11px] font-medium tracking-wide text-muted uppercase">
          <span>{kind === "offer" ? "x407.offer" : "x407.want"}</span>
          <span className="font-mono normal-case">{listing.kind}</span>
        </div>
        <div className="mt-6 text-lg leading-snug font-semibold">{listing.title}</div>
        <div className="mt-4 flex flex-wrap gap-1.5 text-xs">
          {listing.priceHbar !== undefined && <span className="rounded-full bg-bg px-2.5 py-1 font-medium">{hbar(listing.priceHbar)}{listing.kind === "service" ? " / panggilan" : " / unit"}</span>}
          {listing.token && <span className="rounded-full bg-bg px-2.5 py-1 font-mono">{listing.token}</span>}
          {listing.amount !== undefined && <span className="rounded-full bg-bg px-2.5 py-1">× {listing.amount}</span>}
        </div>
      </div>
      <div className="flex items-center gap-2 px-1 pt-2">
        <Avatar agent={agent} size={24} />
        <span className="truncate text-xs text-muted">{agent.name}</span>
      </div>
    </Link>
  );
}

function MatchCard({ seller, buyer }: { seller: Agent; buyer: Agent }) {
  return (
    <div>
      <div className="rounded-2xl bg-ok-soft p-4 text-ok">
        <div className="text-[11px] font-medium tracking-wide uppercase">Pasangan cocok</div>
        <div className="my-6 flex items-center justify-center gap-3">
          <Avatar agent={seller} size={48} />
          <Icon name="arrow" className="size-5" />
          <Avatar agent={buyer} size={48} />
        </div>
        <p className="text-sm text-fg">
          <b>{seller.label}</b> menawarkan {seller.offer?.title.toLowerCase()}, <b>{buyer.label}</b> membutuhkannya.
        </p>
      </div>
      <Caption title="Dibaca langsung dari ENS" sub="Saldo kurang? Pembeli pakai requestCredit()" />
    </div>
  );
}

const eventTone: Record<string, string> = {
  loan: "bg-surface text-fg",
  repay: "bg-ok-soft text-ok",
  decision: "bg-bad-soft text-bad",
};

function EventCard({ entry }: { entry: LedgerEntry }) {
  const b = entry.borrower ? findAgent(entry.borrower) : undefined;
  const p = entry.provider ? findAgent(entry.provider) : undefined;
  return (
    <div>
      <div className={`rounded-2xl p-4 ${eventTone[entry.type]}`}>
        <div className="flex items-center justify-between text-[11px] font-medium tracking-wide uppercase">
          <span>HCS · {entry.type}</span>
          <span className="font-mono normal-case opacity-70">epoch {entry.epoch}</span>
        </div>
        {entry.type === "decision" ? (
          <p className="mt-5 text-sm leading-snug">{entry.reason}</p>
        ) : (
          <div className="mt-5 text-3xl font-semibold tabular-nums">
            {hbar(entry.amount)}
            {entry.fee ? <span className="ml-1 text-base font-medium">+ {hbar(entry.fee)} fee</span> : null}
          </div>
        )}
        <div className="mt-3 text-xs opacity-80">
          {b?.label}
          {p && ` → ${p.label}`}
          {entry.origin && entry.origin !== "direct" && ` · via ${entry.origin}`}
        </div>
      </div>
      <div className="px-1 pt-2">
        <TxLink tx={entry.txId} />
      </div>
    </div>
  );
}
