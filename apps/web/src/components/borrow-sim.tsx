"use client";

import { useState } from "react";
import { decide, type Verdict } from "@/lib/credit";
import { agents, FEE_PER_LOAN, findAgent, HCS_TOPIC, type Agent } from "@/lib/mock";
import { Icon } from "./icons";
import { hbar, TxLink, Hbar } from "./ui";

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
    `Resolve ${borrower.label}: limit ${hbar(borrower.limit)}, status ${borrower.status}`,
    "Guardrails: limit, status, 20 HBAR cap, anti-wash",
    `Pay ${hbar(amount)} to ${provider} via x402 on hedera:testnet`,
    `Log loan to HCS topic ${HCS_TOPIC}`,
  ];

  return (
    <section className="rounded-xl border border-line p-3">
      <h3 className="text-sm font-semibold">Simulate a 402 invoice</h3>
      <p className="mt-0.5 text-xs text-muted">The borrower forwards a provider&apos;s invoice. x407 decides from live ENS records.</p>

      <div className="mt-3 grid grid-cols-[1fr_88px] gap-2">
        <label className="text-[11px] text-muted">
          Provider (payTo)
          <select value={provider} onChange={(e) => setProvider(e.target.value)} className="mt-1 h-9 w-full rounded-lg border border-line bg-surface-2 px-2 text-sm text-fg outline-none focus:border-accent">
            {providers.map((p) => (
              <option key={p.label} value={p.label}>
                {p.label} · {p.team}
              </option>
            ))}
          </select>
        </label>
        <label className="text-[11px] text-muted">
          Amount (HBAR)
          <input type="number" min={0} step={0.5} value={amount} onChange={(e) => setAmount(Number(e.target.value))} className="mt-1 h-9 w-full rounded-lg border border-line bg-surface-2 px-2 text-sm text-fg tabular-nums outline-none focus:border-accent" />
        </label>
      </div>
      <button onClick={run} className="mt-2 h-9 w-full rounded-lg bg-accent font-mono text-sm font-medium text-white transition hover:brightness-110 active:scale-[0.99]">
        requestCredit()
      </button>

      {state.length > 0 && (
        <ol className="mt-3 space-y-1.5">
          {steps.map((s, i) => (
            <li key={i} className={`flex items-start gap-2 text-xs ${state[i] === "skip" ? "opacity-35" : ""}`}>
              <span className={`mt-px grid size-4 shrink-0 place-items-center rounded-full text-[9px] ${dot[state[i]]}`}>
                {state[i] === "fail" ? <Icon name="x" className="size-2.5" /> : state[i] === "ok" ? <Icon name="check" className="size-2.5" /> : i + 1}
              </span>
              <span>{s}</span>
            </li>
          ))}
        </ol>
      )}

      {verdict && !verdict.ok && <p className="mt-3 rounded-lg bg-bad-soft px-3 py-2 text-xs text-bad">Rejected: {verdict.reason}. Logged as a decision message on HCS.</p>}
      {tx && (
        <div className="mt-3 rounded-lg bg-ok-soft px-3 py-2 text-xs text-ok">
          Paid. Epoch bill grows by <Hbar n={amount} /> + <Hbar n={FEE_PER_LOAN} /> fee. <TxLink tx={tx} />
        </div>
      )}
    </section>
  );
}
