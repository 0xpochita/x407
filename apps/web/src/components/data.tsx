"use client";

// The server layout reads the snapshot once and hands it to client components here.
import { createContext, useContext, useState } from "react";
import type { Snapshot } from "@/lib/data/types";

const Ctx = createContext<Snapshot | null>(null);

export function DataProvider({ value, children }: { value: Snapshot; children: React.ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useData() {
  const v = useContext(Ctx);
  if (!v) throw new Error("DataProvider is missing");
  return v;
}

const KEY = "x407-operator-token";

/** Operator token typed by the operator; kept for this browser tab only. */
export function useOperatorToken() {
  const [token, set] = useState(() => (typeof window === "undefined" ? "" : (sessionStorage.getItem(KEY) ?? "")));
  const save = (v: string) => {
    set(v);
    sessionStorage.setItem(KEY, v);
  };
  return [token, save] as const;
}

export function TokenField({ token, onChange }: { token: string; onChange: (v: string) => void }) {
  return (
    <input
      type="password"
      value={token}
      onChange={(e) => onChange(e.target.value)}
      placeholder="Operator token"
      aria-label="Operator token"
      autoComplete="off"
      className="h-9 w-full rounded-lg border border-line bg-surface-2 px-2.5 text-sm outline-none focus:border-accent"
    />
  );
}

export async function api<T = Record<string, unknown>>(path: string, body: unknown, token: string) {
  const res = await fetch(path, { method: "POST", headers: { "content-type": "application/json", ...(token && { authorization: `Bearer ${token}` }) }, body: JSON.stringify(body) });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string; reason?: string };
  return { ok: res.ok, status: res.status, data, message: data.error ?? data.reason ?? `Request failed (${res.status})` };
}
