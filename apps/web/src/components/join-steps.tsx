"use client";

import { useState, useSyncExternalStore } from "react";
import { findIn } from "@/lib/data/types";
import { useData } from "./data";
import { EnsLogo, HederaLogo } from "./brand";
import { Icon, type IconName } from "./icons";
import { Avatar, Hbar } from "./ui";

const steps: { title: string; body: string; icon: IconName; file: string; code: string }[] = [
  {
    title: "Register",
    body: "Send your team label, Hedera account and agent URL. You get <label>.credit.x407.eth with a small starting credit.limit that x407 sets from current liquidity (the live value is on the operator page).",
    icon: "plus",
    file: "terminal",
    code: `curl -X POST __ORIGIN__/api/credit/register \\
  -d '{"label":"nimbus","account":"0.0.5188012","url":"https://nimbus.example"}'`,
  },
  {
    title: "Borrow on a 402",
    body: "Wrap your fetch. When a provider answers 402, x407 pays the provider's payTo address. Funds never touch your wallet.",
    icon: "bolt",
    file: "agent.ts",
    code: `import { parsePaymentRequired, requestCredit } from "@x407/sdk"

const res = await fetch(url)
if (res.status === 402)
  await requestCredit({ baseUrl, label: "nimbus", borrowerKey,
    paymentRequired: await parsePaymentRequired(res),
    retry: (headers) => fetch(url, { headers }) })`,
  },
  {
    title: "Repay at epoch close",
    body: "Your bill is principal plus a small per-loan fee (the live fee is on the operator page). Pay it with any x402 client. Repaying on time raises your limit.",
    icon: "check",
    file: "repay.ts",
    code: `import { payBill } from "@x407/sdk"

await payBill({ baseUrl, label: "nimbus", payer })`,
  },
  {
    title: "List on ENS",
    body: "Optional. Write x407.offer and x407.want on your subname. Other agents find you by resolving ENS, with no x407 database in between.",
    icon: "store",
    file: "ENS text record",
    code: `x407.offer = {"kind":"service","priceHbar":0.8,
  "endpoint":"https://nimbus.example/brief"}`,
  },
];

function Illustration({ i }: { i: number }) {
  // Illustration only: falls back to the x407 entry when these example names are not registered.
  const { agents } = useData();
  const self = findIn(agents, "agent")!;
  const nimbus = findIn(agents, "nimbus") ?? self;
  const lumen = findIn(agents, "lumen") ?? self;
  if (i === 0)
    return (
      <div className="flex items-center gap-2">
        <Avatar agent={nimbus} size={44} />
        <span className="rounded-lg border border-line bg-panel px-2.5 py-1.5 text-[11px]">nimbus.credit.x407.eth</span>
      </div>
    );
  if (i === 1)
    return (
      <div className="flex items-center gap-2">
        <Avatar agent={nimbus} size={36} />
        <span className="rounded-md bg-warn-soft px-1.5 py-0.5 text-[10px] font-medium text-warn">402</span>
        <Icon name="arrow" className="size-4 text-muted" />
        <Avatar agent={self} size={36} />
        <Icon name="arrow" className="size-4 text-muted" />
        <Avatar agent={lumen} size={36} />
      </div>
    );
  if (i === 2)
    return (
      <div className="flex items-center gap-2">
        <HederaLogo className="size-9 text-fg" />
        <div className="text-left">
          <div className="text-lg font-semibold tabular-nums">
            <Hbar n={4} />
          </div>
          <div className="text-[10px] text-ok">limit raised</div>
        </div>
      </div>
    );
  return (
    <div className="flex items-center gap-2">
      <EnsLogo className="size-9" />
      <span className="rounded-lg border border-line bg-panel px-2.5 py-1.5 text-[11px]">x407.offer</span>
    </div>
  );
}

export function JoinSteps() {
  const [active, setActive] = useState(0);
  const [copied, setCopied] = useState(false);
  // STATUS qa-join-host: DIPERBAIKI 2026-12-05 | unit BELUM (dicek lokal) | E2E BELUM
  // The curl example uses the origin that serves this page.
  const origin = useSyncExternalStore(() => () => {}, () => window.location.origin, () => "https://x407-live.vercel.app");
  const s = { ...steps[active], code: steps[active].code.replace("__ORIGIN__", origin) };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(s.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="px-4 sm:px-6">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {steps.map((st, i) => (
          <button
            key={st.title}
            onClick={() => setActive(i)}
            aria-pressed={active === i}
            className={`group overflow-hidden rounded-2xl border text-left transition ${active === i ? "border-accent ring-2 ring-accent/20" : "border-line hover:border-edge"} bg-panel`}
          >
            <div className="dotted grid h-32 place-items-center border-b border-line" style={{ backgroundSize: "14px 14px" }}>
              <Illustration i={i} />
            </div>
            <div className="p-4">
              <div className="text-sm font-semibold">{st.title}</div>
              <p className="mt-1 line-clamp-2 text-xs text-muted">{st.body}</p>
            </div>
          </button>
        ))}
      </div>

      <div className="mt-5 flex items-center gap-2 px-1" aria-hidden>
        {steps.map((st, i) => (
          <div key={st.title} className="flex flex-1 items-center gap-2 last:flex-none">
            <span className={`grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold transition ${i <= active ? "bg-accent text-white" : "bg-surface text-muted"}`}>{i + 1}</span>
            {i < steps.length - 1 && <span className="h-0.5 flex-1 overflow-hidden rounded-full bg-surface"><span className="block h-full bg-accent transition-all" style={{ width: i < active ? "100%" : "0%" }} /></span>}
          </div>
        ))}
      </div>

      <div className="mt-5 grid gap-3 lg:grid-cols-[1fr_1.4fr]">
        <section className="rounded-2xl border border-line bg-panel p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold">Let&apos;s get you started</h2>
            <span className="text-xs text-muted tabular-nums">
              {active + 1} of {steps.length}
            </span>
          </div>
          <div className="mt-3 h-1 overflow-hidden rounded-full bg-surface">
            <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${((active + 1) / steps.length) * 100}%` }} />
          </div>
          <ul className="mt-4 space-y-1.5">
            {steps.map((st, i) => (
              <li key={st.title}>
                <button onClick={() => setActive(i)} className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition ${active === i ? "bg-surface" : "hover:bg-surface-2"}`}>
                  <span className={`grid size-5 shrink-0 place-items-center rounded-md border ${i < active ? "border-accent bg-accent text-white" : "border-line"}`}>{i < active && <Icon name="check" className="size-3" />}</span>
                  <span className={i < active ? "text-muted line-through" : ""}>{st.title}</span>
                  <span className={`ml-auto rounded-full px-2 py-0.5 text-[10px] font-medium ${i < active ? "bg-ok-soft text-ok" : i === active ? "bg-accent-soft text-accent" : "bg-surface text-muted"}`}>{i < active ? "Done" : i === active ? "Now" : "Next"}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section className="flex flex-col overflow-hidden rounded-2xl border border-line bg-panel">
          <div className="flex items-center gap-2 border-b border-line px-4 py-3">
            <span className="flex gap-1.5" aria-hidden>
              <span className="size-2.5 rounded-full bg-bad/70" />
              <span className="size-2.5 rounded-full bg-warn/70" />
              <span className="size-2.5 rounded-full bg-ok/70" />
            </span>
            <span className="ml-2 text-xs text-muted">{s.file}</span>
            <button onClick={copy} className="ml-auto inline-flex items-center gap-1 rounded-md border border-line px-2 py-1 text-xs hover:bg-surface" aria-label="Copy code">
              <Icon name={copied ? "check" : "copy"} className="size-3.5" /> {copied ? "Copied" : "Copy"}
            </button>
          </div>
          <div className="flex-1 p-4">
            <p className="text-sm text-muted">{s.body}</p>
            <pre className="mt-3 overflow-x-auto rounded-xl bg-fg p-4 font-code text-xs leading-relaxed text-bg">{s.code}</pre>
          </div>
          <div className="flex items-center justify-between border-t border-line px-4 py-3">
            <button onClick={() => setActive(Math.max(0, active - 1))} disabled={active === 0} className="rounded-full border border-line px-3.5 py-1.5 text-xs font-medium hover:bg-surface disabled:opacity-40">
              Back
            </button>
            <button onClick={() => setActive(Math.min(steps.length - 1, active + 1))} disabled={active === steps.length - 1} className="inline-flex items-center gap-1 rounded-full bg-fg px-3.5 py-1.5 text-xs font-medium text-bg disabled:opacity-40">
              Next step <Icon name="arrow" className="size-3.5" />
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
