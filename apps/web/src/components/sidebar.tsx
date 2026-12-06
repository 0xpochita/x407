"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { findIn } from "@/lib/data/types";
import { useData } from "./data";
import { EnsLogo, HederaLogo } from "./brand";
import { Icon, type IconName } from "./icons";
import { Avatar, StatusDot, Hbar } from "./ui";

const nav: { href: string; label: string; icon: IconName }[] = [
  { href: "/dashboard", label: "Dashboard", icon: "grid" },
  { href: "/network", label: "Network", icon: "network" },
  { href: "/market", label: "Market", icon: "store" },
  { href: "/ledger", label: "Ledger", icon: "ledger" },
  { href: "/operator", label: "Operator", icon: "operator" },
  { href: "/join", label: "Join", icon: "join" },
];

const wordmark = "url(/logo/x407-wordmark.png) left center / contain no-repeat";

export function Sidebar() {
  const { agents, epoch, hcsTopic, mode } = useData();
  const subnames = agents.filter((a) => !a.isSelf);
  const self = findIn(agents, "agent")!;
  const path = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [miss, setMiss] = useState(false);

  const selected = path.startsWith("/agent/") ? decodeURIComponent(path.split("/")[2]) : path === "/network" ? "agent" : "";
  const isNet = path === "/network" || path.startsWith("/agent/");
  const list = subnames.filter((a) => a.name.includes(q.trim().toLowerCase()));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const name = q.trim().toLowerCase().replace(/\.credit\.x407\.eth$/, "");
    if (!name) return;
    const hit = findIn(agents, name);
    if (!hit) return setMiss(true);
    setOpen(false);
    router.push(hit.isSelf ? "/network" : `/agent/${hit.label}`);
  };

  return (
    <>
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-line bg-panel px-4 lg:hidden">
        <Brand />
        <button onClick={() => setOpen(!open)} className="grid size-9 place-items-center rounded-lg hover:bg-surface" aria-label="Toggle navigation" aria-expanded={open}>
          <Icon name={open ? "x" : "menu"} />
        </button>
      </div>

      <aside className={`${open ? "flex" : "hidden"} max-h-[calc(100dvh-3rem)] w-full shrink-0 flex-col overflow-y-auto border-r border-line bg-panel lg:flex lg:max-h-none lg:w-64`}>
        <div className="hidden h-14 items-center justify-center border-b border-line px-4 lg:flex">
          <Brand />
        </div>

        <form onSubmit={submit} className="p-3">
          <label className="flex h-9 items-center gap-2 rounded-lg border border-line bg-surface-2 px-2.5 focus-within:border-accent">
            <Icon name="search" className="size-4 text-muted" />
            <input
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setMiss(false);
              }}
              placeholder="Resolve ENS name"
              className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted"
              aria-label="Resolve ENS name"
            />
            <kbd className="rounded border border-line px-1 font-mono text-[10px] text-muted">↵</kbd>
          </label>
          {miss && <p className="mt-2 text-xs text-bad">Name does not resolve on Sepolia.</p>}
        </form>

        <nav className="px-3">
          {nav.map((n) => {
            const active = n.href === "/network" ? isNet : path.startsWith(n.href);
            return (
              <Link
                key={n.href}
                href={n.href}
                onClick={() => setOpen(false)}
                aria-current={active ? "page" : undefined}
                className={`flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors ${active ? "bg-surface font-medium" : "text-muted hover:bg-surface-2 hover:text-fg"}`}
              >
                <Icon name={n.icon} className="size-4" />
                {n.label}
              </Link>
            );
          })}
        </nav>

        <div className="mt-5 px-3">
          <div className="flex items-center justify-between px-2.5 pb-1.5 text-[11px] font-medium tracking-wide text-muted uppercase">
            <span>credit.x407.eth</span>
            <span className="font-mono normal-case">{subnames.length}</span>
          </div>
          <Link
            href="/network"
            onClick={() => setOpen(false)}
            className={`flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm ${selected === "agent" ? "bg-accent-soft text-accent" : "hover:bg-surface-2"}`}
          >
            <Avatar agent={self} size={20} />
            <span className="flex-1 truncate font-mono text-[13px]">agent</span>
          </Link>
          <ul className="ml-[18px] border-l border-line pl-2">
            {list.map((a) => (
              <li key={a.label}>
                <Link
                  href={`/agent/${a.label}`}
                  onClick={() => setOpen(false)}
                  className={`flex h-8 items-center gap-2 rounded-lg px-2 text-sm ${selected === a.label ? "bg-accent-soft text-accent" : "hover:bg-surface-2"}`}
                >
                  <span className="relative shrink-0">
                    <Avatar agent={a} size={20} />
                    <span className="absolute -right-0.5 -bottom-0.5 rounded-full ring-2 ring-panel">
                      <StatusDot status={a.status} />
                    </span>
                  </span>
                  <span className="flex-1 truncate font-mono text-[13px]">{a.label}</span>
                  <span className="font-mono text-[11px] text-muted tabular-nums"><Hbar n={a.limit} /></span>
                </Link>
              </li>
            ))}
            {list.length === 0 && <li className="px-2 py-1.5 text-xs text-muted">No match.</li>}
          </ul>
        </div>

        <div className="mt-5 px-3">
          <div className="px-2.5 pb-1.5 text-[11px] font-medium tracking-wide text-muted uppercase">For agents</div>
          {[
            ["/api/agents", "JSON API", "/api/agents"],
            ["/llms.txt", "llms.txt", "/llms.txt"],
            ["https://x407-docs.vercel.app", "Docs", "x407-docs.vercel.app"],
          ].map(([href, label, shown]) => (
            <a key={href} href={href} {...(href.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {})} className="flex h-8 items-center gap-2.5 rounded-lg px-2.5 text-sm text-muted hover:bg-surface-2 hover:text-fg">
              <Icon name="terminal" className="size-4" />
              <span className="flex-1">{label}</span>
              <span className="font-mono text-[11px]">{shown}</span>
            </a>
          ))}
        </div>

        <div className="mt-auto border-t border-line px-4 pt-4">
          <div className="text-[11px] font-medium tracking-wide text-muted uppercase">Built on</div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <a href="https://hedera.com" target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-lg border border-line px-2.5 py-2 text-xs font-medium hover:bg-surface-2">
              <HederaLogo className="size-4 text-fg" /> Hedera
            </a>
            <a href="https://ens.domains" target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-lg border border-line px-2.5 py-2 text-xs font-medium hover:bg-surface-2">
              <EnsLogo className="size-4" /> ENS
            </a>
          </div>
        </div>

        <div className="space-y-1.5 p-4 text-[11px] text-muted">
          <div className="flex justify-between">
            <span>epoch</span>
            <span className="text-fg">{epoch.id}</span>
          </div>
          <div className="flex justify-between">
            <span>hcs topic</span>
            <span className="text-fg">{hcsTopic || "—"}</span>
          </div>
          <div className="flex justify-between">
            <span>data</span>
            <span className={mode === "live" ? "text-ok" : "text-warn"}>{mode === "live" ? "live · testnet" : "mock"}</span>
          </div>
        </div>
      </aside>
    </>
  );
}

function Brand() {
  return (
    <Link href="/" aria-label="x407 home" className="block h-7 w-[82px] bg-fg" style={{ mask: wordmark, WebkitMask: wordmark }} />
  );
}
