"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { findIn } from "@/lib/data/types";
import { useData } from "./data";
import { EnsLogo } from "./brand";

export function ResolveBox() {
  const { agents, mode } = useData();
  const router = useRouter();
  const [found, setFound] = useState("");
  const [q, setQ] = useState("");
  const [miss, setMiss] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = q.trim().toLowerCase().replace(/\.credit\.x407\.eth$/, "");
    if (!name) return;
    const hit = findIn(agents, name);
    if (!hit && mode === "live") {
      // Any other ENS name is resolved on the server.
      const res = await fetch(`/api/agents/${encodeURIComponent(q.trim().toLowerCase())}`).catch(() => null);
      if (!res?.ok) return setMiss(q.trim());
      const c = (await res.json()).credit;
      return setFound(c ? `limit ${c.limit} HBAR · score ${c.score} · ${c.status}` : "Resolved, no credit record");
    }
    if (!hit) return setMiss(q.trim());
    router.push(hit.isSelf ? "/network" : `/agent/${hit.label}`);
  };

  return (
    <form onSubmit={submit} className="rounded-xl border border-line bg-surface-2 p-4">
      <div className="flex items-center gap-2 text-sm text-muted">
        <EnsLogo className="size-4" /> Check any agent&apos;s credit before you accept its order
      </div>
      <div className="mt-3 flex gap-2">
        <input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setMiss("");
            setFound("");
          }}
          placeholder="Enter an ENS name, e.g. nimbus.credit.x407.eth"
          className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-panel px-3 text-sm outline-none placeholder:text-muted focus:border-accent"
          aria-label="ENS name"
        />
        <button className="h-10 rounded-lg bg-fg px-4 text-sm font-medium text-bg hover:brightness-110">Resolve</button>
      </div>
      {found && <p className="mt-2 text-xs text-ok">{found}</p>}
      {miss && <p className="mt-2 text-xs text-bad">{miss} does not resolve on Sepolia.</p>}
    </form>
  );
}
