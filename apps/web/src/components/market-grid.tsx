"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { barter } from "@/lib/credit";
import { agents, BARTER_FEE, type Agent, type Listing } from "@/lib/mock";
import { Icon } from "./icons";
import { Avatar, hbar, TxLink } from "./ui";

type Item = { id: string; side: "offer" | "want"; agent: Agent; listing: Listing };

const items: Item[] = agents.flatMap((a) => [
  ...(a.offer ? [{ id: `${a.label}:offer`, side: "offer" as const, agent: a, listing: a.offer }] : []),
  ...(a.want ? [{ id: `${a.label}:want`, side: "want" as const, agent: a, listing: a.want }] : []),
]);

const tabs = [
  { id: "all", label: "All" },
  { id: "offer", label: "Offers" },
  { id: "want", label: "Wants" },
] as const;

const kindLabel = { service: "API", "hts-ft": "HTS", "hts-nft": "NFT" } as const;

const price = (l: Listing) =>
  l.priceHbar === undefined ? (l.amount ? `× ${l.amount}` : "—") : l.kind === "service" ? `${hbar(l.priceHbar)} / call` : `${hbar(l.priceHbar)} each${l.amount ? ` · × ${l.amount}` : ""}`;

const barterable = (it: Item) => it.side === "offer" && it.listing.kind !== "service" && it.agent.status === "active" && !it.agent.isTest;

type Stage = "draft" | "scheduled" | "signedA" | "executed";

export function MarketGrid() {
  const [view, setView] = useState<"grid" | "list">("grid");
  const [tab, setTab] = useState<(typeof tabs)[number]["id"]>("all");
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [starred, setStarred] = useState<string[]>([]);
  const [stage, setStage] = useState<Stage>("draft");
  const search = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        search.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const shown = items.filter((it) => (tab === "all" || it.side === tab) && `${it.listing.title} ${it.agent.name} ${it.listing.kind}`.toLowerCase().includes(q.trim().toLowerCase()));

  const toggle = (id: string) => {
    setStage("draft");
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p.slice(-1), id]));
  };

  const pair = picked.map((id) => items.find((i) => i.id === id)!);
  const plan = pair.length === 2 ? barter(pair[0].agent, pair[1].agent, BARTER_FEE) : null;

  return (
    <div className="px-4 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
        <div className="flex items-center gap-2">
          <div className="flex rounded-full border border-line bg-panel p-0.5 text-sm">
            {(["list", "grid"] as const).map((v) => (
              <button key={v} onClick={() => setView(v)} aria-pressed={view === v} className={`rounded-full px-3.5 py-1.5 font-medium transition ${view === v ? "bg-surface" : "text-muted hover:text-fg"}`}>
                {v === "list" ? "List view" : "Grid view"}
              </button>
            ))}
          </div>
          <div className="flex gap-1 text-sm">
            {tabs.map((t) => (
              <button key={t.id} onClick={() => setTab(t.id)} className={`rounded-full px-3 py-1.5 transition ${tab === t.id ? "bg-fg text-bg" : "text-muted hover:text-fg"}`}>
                {t.label}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <label className="flex h-9 w-56 items-center gap-2 rounded-full border border-line bg-panel px-3.5">
            <input ref={search} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search listings" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted" aria-label="Search listings" />
            <kbd className="rounded-md border border-line px-1.5 text-[10px] text-muted">⌘K</kbd>
          </label>
          <Link href="/join" className="inline-flex h-9 items-center gap-1.5 rounded-full bg-fg px-4 text-sm font-medium text-bg hover:brightness-110">
            <Icon name="plus" className="size-4" /> Add listing
          </Link>
        </div>
      </div>

      <p className="mt-3 text-xs text-muted">Read live from x407.offer and x407.want ENS records. Tick two HTS offers from different teams to propose an atomic barter.</p>

      {view === "grid" ? (
        <div className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
          {shown.map((it) => (
            <Card key={it.id} it={it} picked={picked.includes(it.id)} starred={starred.includes(it.id)} onPick={() => toggle(it.id)} onStar={() => setStarred((s) => (s.includes(it.id) ? s.filter((x) => x !== it.id) : [...s, it.id]))} />
          ))}
        </div>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-2xl border border-line bg-panel">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="border-b border-line text-left text-[11px] tracking-wide text-muted uppercase">
              <tr>
                <th className="w-10 px-4 py-3" />
                <th className="px-4 py-3 font-medium">Listing</th>
                <th className="px-4 py-3 font-medium">Type</th>
                <th className="px-4 py-3 font-medium">Price</th>
                <th className="px-4 py-3 font-medium">Agent</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {shown.map((it) => (
                <tr key={it.id} className="hover:bg-surface-2">
                  <td className="px-4 py-3">
                    <input type="checkbox" checked={picked.includes(it.id)} disabled={!barterable(it)} onChange={() => toggle(it.id)} className="size-4 accent-[var(--accent)] disabled:opacity-30" aria-label={`Select ${it.listing.title}`} />
                  </td>
                  <td className="px-4 py-3 font-medium">{it.listing.title}</td>
                  <td className="px-4 py-3 text-muted">
                    {it.side} · {it.listing.kind}
                  </td>
                  <td className="px-4 py-3 tabular-nums">{price(it.listing)}</td>
                  <td className="px-4 py-3">
                    <Link href={`/agent/${it.agent.label}`} className="flex items-center gap-2 hover:underline">
                      <Avatar agent={it.agent} size={22} /> {it.agent.name}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {shown.length === 0 && <p className="py-16 text-center text-sm text-muted">No listings match.</p>}

      <div className="mt-6 flex items-center justify-between">
        <span className="text-xs text-muted">
          {shown.length} of {items.length} listings
        </span>
        <button disabled className="rounded-full border border-line px-4 py-1.5 text-sm font-medium text-muted">
          All listings loaded
        </button>
      </div>

      {pair.length > 0 && (
        <div className="sticky bottom-4 mt-6 rounded-2xl border border-line bg-panel p-4 shadow-lg">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Icon name="swap" className="size-4" /> Barter proposal
              <span className="font-normal text-muted">{pair.length}/2 selected</span>
            </div>
            <button
              onClick={() => {
                setPicked([]);
                setStage("draft");
              }}
              className="text-xs text-muted hover:text-fg"
            >
              Clear
            </button>
          </div>

          {!plan && <p className="mt-2 text-sm text-muted">Pick one more HTS offer from another team.</p>}
          {plan && !plan.ok && <p className="mt-3 rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">Rejected: {plan.reason}.</p>}
          {plan && plan.ok && (
            <div className="mt-3 grid gap-4 lg:grid-cols-[1.3fr_1fr]">
              <ul className="divide-y divide-line rounded-xl border border-line text-sm">
                {plan.legs.map((l, i) => (
                  <li key={i} className="flex items-center justify-between gap-3 px-3 py-2">
                    <span>
                      <b className="font-medium">{l.from}</b> → <b className="font-medium">{l.to}</b> · {l.what}
                    </span>
                    <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-medium ${l.revenue ? "bg-ok-soft text-ok" : "bg-surface text-muted"}`}>{l.revenue ? "revenue" : "asset"}</span>
                  </li>
                ))}
              </ul>
              <div className="space-y-3 text-sm">
                <dl className="space-y-1">
                  <div className="flex justify-between">
                    <dt className="text-muted">Valuation</dt>
                    <dd className="tabular-nums">
                      {hbar(plan.valueA)} ↔ {hbar(plan.valueB)}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-muted">Gap</dt>
                    <dd className="tabular-nums">{plan.gap ? `${hbar(plan.gap)} lent to ${plan.gapPayer}` : "none"}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-muted">x407 fees</dt>
                    <dd className="text-ok tabular-nums">+{hbar(plan.fees)}</dd>
                  </div>
                </dl>
                <Signing stage={stage} setStage={setStage} a={pair[0].agent.label} b={pair[1].agent.label} />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Signing({ stage, setStage, a, b }: { stage: Stage; setStage: (s: Stage) => void; a: string; b: string }) {
  if (stage === "draft")
    return (
      <button onClick={() => setStage("scheduled")} className="h-9 w-full rounded-lg bg-fg text-sm font-medium text-bg hover:brightness-110">
        Create scheduled transaction
      </button>
    );
  if (stage === "executed")
    return (
      <div className="rounded-lg bg-ok-soft px-3 py-2 text-xs text-ok">
        Executed atomically. All legs settled in one transaction. <TxLink tx="0.0.5123401@1733385600.000407407" />
      </div>
    );
  return (
    <div className="space-y-2">
      <div className="text-xs text-muted">ScheduleCreate 0.0.5123777 · expires in 30 min · all legs run together or not at all</div>
      <div className="grid grid-cols-2 gap-2">
        <button disabled={stage !== "scheduled"} onClick={() => setStage("signedA")} className="h-9 rounded-lg border border-line text-sm font-medium hover:bg-surface disabled:border-ok disabled:text-ok">
          {stage === "scheduled" ? `Sign as ${a}` : `${a} signed`}
        </button>
        <button disabled={stage !== "signedA"} onClick={() => setStage("executed")} className="h-9 rounded-lg border border-line text-sm font-medium hover:bg-surface disabled:opacity-40">
          Sign as {b}
        </button>
      </div>
    </div>
  );
}

function Card({ it, picked, starred, onPick, onStar }: { it: Item; picked: boolean; starred: boolean; onPick: () => void; onStar: () => void }) {
  const can = barterable(it);
  const l = it.listing;
  return (
    <article className={`flex flex-col rounded-2xl border bg-panel p-3 transition ${picked ? "border-accent ring-2 ring-accent/25" : "border-line hover:shadow-md"}`}>
      <div className="flex items-center gap-2">
        <input type="checkbox" checked={picked} disabled={!can} onChange={onPick} className="size-4 accent-[var(--accent)] disabled:opacity-30" aria-label={`Select ${l.title} for barter`} title={can ? "Select for barter" : "Only active HTS offers can be bartered"} />
        <button onClick={onStar} aria-pressed={starred} aria-label="Star listing" className={starred ? "text-warn" : "text-muted hover:text-fg"}>
          <Icon name="star" className="size-4" />
        </button>
        <Link href={`/agent/${it.agent.label}`} className="ml-auto text-muted hover:text-fg" aria-label={`Open ${it.agent.name}`}>
          <Icon name="more" className="size-5" />
        </Link>
      </div>

      <div className="mt-3">
        {l.kind === "hts-nft" ? (
          <div className="relative grid aspect-[4/3] place-items-center overflow-hidden rounded-xl" style={{ background: `linear-gradient(135deg, ${it.agent.hue[0]}, ${it.agent.hue[1]})` }}>
            <span className="absolute top-2 left-2 rounded-md bg-black/30 px-1.5 py-0.5 text-[10px] font-medium text-white backdrop-blur">NFT · {l.token}</span>
            <Avatar agent={it.agent} size={44} />
          </div>
        ) : (
          <div className={`grid aspect-[4/3] place-items-center rounded-xl ${it.side === "want" ? "border-2 border-dashed border-line" : "bg-surface-2"}`}>
            <span className="grid size-14 place-items-center rounded-xl border border-line bg-panel text-xs font-semibold text-muted">{it.side === "want" ? "WANT" : kindLabel[l.kind]}</span>
          </div>
        )}
      </div>

      <div className="mt-3 text-center">
        <div className="truncate text-sm font-medium">{l.title}</div>
        <div className="mt-0.5 text-xs text-muted tabular-nums">{price(l)}</div>
        <div className="mt-2 flex items-center justify-center gap-1.5 text-[11px] text-muted">
          <Avatar agent={it.agent} size={16} />
          <span className="truncate">{it.agent.label}</span>
        </div>
      </div>
    </article>
  );
}
