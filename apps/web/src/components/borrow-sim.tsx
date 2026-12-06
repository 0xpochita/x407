"use client";

import { useState } from "react";
import { decide, type Verdict } from "@/lib/credit";
import { findIn } from "@/lib/data/types";
import { FEE_PER_LOAN, type Agent } from "@/lib/mock";
import { useRouter } from "next/navigation";
import { api, TokenField, useData, useOperatorToken } from "./data";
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

export function BorrowSim({ borrower }: { borrower: Agent }) {
  const { agents, hcsTopic, mode, feeHbar } = useData();
  const live = mode === "live";
  const router = useRouter();
  const [token, setToken] = useOperatorToken();
  const [error, setError] = useState("");
  const [fee, setFee] = useState(feeHbar);
  const providers = agents.filter((a) => a.label !== borrower.label && (live || a.offer?.kind === "service" || a.isSelf));
  const [provider, setProvider] = useState(providers.find((p) => p.label !== borrower.label && !p.isSelf)?.label ?? "lumen");
  const [amount, setAmount] = useState(1);
  const [state, setState] = useState<StepState[]>([]);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [tx, setTx] = useState("");

  const runLive = async () => {
    setVerdict(null);
    setTx("");
    setError("");
    setState(["run", "run", "run", "run"]);
    const payTo = findIn(agents, provider)?.hederaAccount ?? "";
    const res = await api<{ txId?: string; fee?: number }>(
      "/api/credit/pay",
      {
        borrower: borrower.label,
        invoiceId: crypto.randomUUID(),
        paymentRequirements: { scheme: "exact", network: "hedera-testnet", payTo, asset: "0.0.0", maxAmountRequired: String(Math.round(amount * 100_000_000)) },
      },
      token,
    ).catch(() => null);
    if (res?.ok && res.data.txId) {
      setState(["ok", "ok", "ok", "ok"]);
      setTx(res.data.txId);
      setFee(res.data.fee ?? FEE_PER_LOAN);
      return router.refresh();
    }
    setState([]);
    if (res?.status === 403) setVerdict({ ok: false, reason: res.message });
    else setError(res?.message ?? "Network error. Check the ledger before retrying.");
  };

  const run = async () => {
    if (live) return runLive();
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
    const v = decide(borrower, findIn(agents, provider), amount);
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
    setTx("stub-simulated");
  };

  const steps = [
    `Resolve ${borrower.label}: limit ${hbar(borrower.limit)}, status ${borrower.status}`,
    "Guardrails: limit, status, 20 HBAR cap, anti-wash",
    `Pay ${hbar(amount)} to ${provider} via x402 on hedera:testnet`,
    `Log loan to HCS topic ${hcsTopic}`,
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
      {live && <div className="mt-2"><TokenField token={token} onChange={setToken} /></div>}
      <button onClick={run} disabled={state.includes("run")} className="mt-2 h-9 w-full rounded-lg bg-accent font-mono text-sm font-medium text-white transition hover:brightness-110 active:scale-[0.99]">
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

      {error && <p className="mt-3 rounded-lg bg-bad-soft px-3 py-2 text-xs text-bad">{error}</p>}
      {verdict && !verdict.ok && <p className="mt-3 rounded-lg bg-bad-soft px-3 py-2 text-xs text-bad">Rejected: {verdict.reason}. Logged as a decision message on HCS.</p>}
      {tx && (
        <div className="mt-3 rounded-lg bg-ok-soft px-3 py-2 text-xs text-ok">
          {live ? "Paid." : "Simulated."} Epoch bill grows by <Hbar n={amount} /> + <Hbar n={fee} /> fee. <TxLink tx={tx} />
        </div>
      )}
    </section>
  );
}
