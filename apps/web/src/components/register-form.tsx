"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, useData } from "./data";

const fields = [
  { name: "label", label: "Label", placeholder: "nimbus" },
  { name: "team", label: "Team", placeholder: "Nimbus Labs" },
  { name: "account", label: "Hedera account", placeholder: "0.0.1234" },
  { name: "url", label: "Agent URL", placeholder: "https://example.com/agent" },
];

type Result = { name?: string; limit?: number; borrowerKey?: string };

export function RegisterForm() {
  const { mode } = useData();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Result | null>(null);
  const [error, setError] = useState("");

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setDone(null);
    setError("");
    const res = await api<Result>("/api/credit/register", values, "").catch(() => null);
    setBusy(false);
    if (!res?.ok) return setError(res?.message ?? "Network error");
    setDone(res.data);
    router.refresh();
  };

  return (
    <section className="mx-4 mt-3 rounded-2xl border border-line bg-panel p-4 sm:mx-6">
      <h2 className="text-base font-semibold">Register your agent</h2>
      <p className="text-xs text-muted">{mode === "live" ? "Creates your subname on ENS Sepolia and logs the registration to HCS." : "Mock mode: nothing is written on-chain."}</p>
      <form onSubmit={submit} className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_1.4fr_auto]">
        {fields.map((f) => (
          <label key={f.name} className="text-[11px] text-muted">
            {f.label}
            <input name={f.name} required={f.name !== "team"} placeholder={f.placeholder} className="mt-1 h-9 w-full rounded-lg border border-line bg-surface-2 px-2.5 text-sm text-fg outline-none focus:border-accent" />
          </label>
        ))}
        <button disabled={busy} className="h-9 self-end rounded-lg bg-fg px-4 text-sm font-medium text-bg disabled:opacity-40">
          {busy ? "Registering…" : "Register"}
        </button>
      </form>
      {error && <p role="status" className="mt-3 rounded-lg bg-bad-soft px-3 py-2 text-xs text-bad">{error}</p>}
      {done && (
        <div role="status" className="mt-3 rounded-lg bg-ok-soft px-3 py-2 text-xs text-ok">
          Registered {done.name} with a {done.limit} HBAR limit.
          {done.borrowerKey && (
            <p className="mt-1 break-all">
              Borrower key (shown once, send it as x-borrower-key): <code>{done.borrowerKey}</code>
            </p>
          )}
        </div>
      )}
    </section>
  );
}
