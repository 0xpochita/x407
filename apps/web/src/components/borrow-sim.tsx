"use client";

import { useState } from "react";
import { decide, type Verdict } from "@/lib/credit";
import { agents, FEE_PER_LOAN, findAgent, HCS_TOPIC, type Agent } from "@/lib/mock";
import { Icon } from "./icons";
import { hbar, TxLink } from "./ui";

type StepState = "idle" | "run" | "ok" | "fail" | "skip";

const dot: Record<StepState, string> = {
  idle: "bg-surface text-muted",
  run: "animate-pulse bg-fg text-bg",
  ok: "bg-ok text-white",
  fail: "bg-bad text-white",
  skip: "bg-surface text-muted",
};

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const providers = agents.filter((a) => a.offer?.kind === "service" || a.isSelf);

export function BorrowSim({ borrower }: { borrower: Agent }) {
  const [provider, setProvider] = useState(providers.find((p) => p.label !== borrower.label && !p.isSelf)?.label ?? "lumen");
  const [amount, setAmount] = useState(1);
  const [state, setState] = useState<StepState[]>([]);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [tx, setTx] = useState("");

  const run = async () => {
    const st: StepState[] = ["run", "idle", "idle", "idle"];
    const show = () => setState([...st]);
    setVerdict(null);
    setTx("");
    show();
    await wait(450);
    st[0] = "ok";
    st[1] = "run";
    show();
    await wait(450);
    const v = decide(borrower, findAgent(provider), amount);
    setVerdict(v);
    if (!v.ok) {
      st.splice(1, 3, "fail", "skip", "skip");
      return show();
    }
    st[1] = "ok";
    st[2] = "run";
    show();
    await wait(600);
    st[2] = "ok";
    st[3] = "ok";
    show();
    setTx(`0.0.5123401@${Math.floor(Date.now() / 1000)}.${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`);
  };

  const steps = [
    `Resolve ${borrower.name}: credit.limit ${hbar(borrower.limit)}, credit.status ${borrower.status}`,
    "Guardrail: batas, status, pokok maks 20 ℏ, anti-wash",
    `Bayar ${hbar(amount)} ke ${provider} via x402 (Blocky402, hedera:testnet)`,
    `Catat loan ke HCS topik ${HCS_TOPIC}`,
  ];

  return (
    <section className="rounded-3xl border border-line p-5">
      <h2 className="font-semibold">Simulasi tagihan 402</h2>
      <p className="mt-1 text-sm text-muted">Peminjam meneruskan tagihan penyedia ke x407. Keputusan dibaca dari record ENS saat permintaan.</p>

      <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_120px_auto]">
        <label className="text-xs text-muted">
          Penyedia (payTo)
          <select value={provider} onChange={(e) => setProvider(e.target.value)} className="mt-1 h-11 w-full rounded-xl bg-surface px-3 text-sm text-fg outline-none">
            {providers.map((p) => (
              <option key={p.label} value={p.label}>
                {p.label} · {p.team}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-muted">
          Nominal (ℏ)
          <input type="number" min={0} step={0.5} value={amount} onChange={(e) => setAmount(Number(e.target.value))} className="mt-1 h-11 w-full rounded-xl bg-surface px-3 text-sm text-fg tabular-nums outline-none" />
        </label>
        <button onClick={run} className="h-11 self-end rounded-full bg-accent px-5 text-sm font-semibold text-white transition hover:brightness-110 active:scale-[0.98]">
          requestCredit()
        </button>
      </div>

      {state.length > 0 && (
        <ol className="mt-5 space-y-2">
          {steps.map((s, i) => (
            <li key={i} className={`flex items-start gap-3 text-sm ${state[i] === "skip" ? "opacity-35" : ""}`}>
              <span className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-[11px] ${dot[state[i]]}`}>
                {state[i] === "fail" ? <Icon name="x" className="size-3" /> : state[i] === "ok" ? <Icon name="check" className="size-3" /> : i + 1}
              </span>
              <span>{s}</span>
            </li>
          ))}
        </ol>
      )}

      {verdict && !verdict.ok && <p className="mt-4 rounded-2xl bg-bad-soft px-4 py-3 text-sm text-bad">Ditolak: {verdict.reason}. Alasan dicatat sebagai pesan decision di HCS.</p>}
      {tx && (
        <div className="mt-4 rounded-2xl bg-ok-soft px-4 py-3 text-sm text-ok">
          Dibayar. Tagihan epoch bertambah {hbar(amount)} + fee {hbar(FEE_PER_LOAN)}. <TxLink tx={tx} />
        </div>
      )}
    </section>
  );
}
