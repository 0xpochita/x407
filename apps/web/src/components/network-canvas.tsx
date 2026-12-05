"use client";

import { useEffect, useRef, useState } from "react";
import { margin, matches } from "@/lib/credit";
import { agents, ERC8004, findAgent, hcsFees, ledger, x407Balance, type Agent, type LedgerEntry } from "@/lib/mock";
import { EnsLogo, HederaLogo } from "./brand";
import { Icon, type IconName } from "./icons";
import { Avatar, hbar, StatusDot, TxLink } from "./ui";

export type Layer = "credit" | "market";

const NODE_W = 248;
const STEP = 268;
const PAD = 56;
const SELF_W = 320;
const SELF_Y = 84;
const SELF_H = 96;
const BUS_Y = 224;
const CHILD_Y = 260;
const CHILD_H = 116;
const ACT_Y = 420;
const ACT_H = 60;
const ACT_STEP = 74;

const children = agents.filter((a) => !a.isSelf);
const W = PAD * 2 + (children.length - 1) * STEP + NODE_W;
const H = 560;
const CX = W / 2;
const left = (i: number) => PAD + i * STEP;
const mid = (i: number) => left(i) + NODE_W / 2;
const pairs = matches(agents);
const m = margin(ledger, hcsFees);

const activity = (label: string) =>
  ledger
    .filter((e) => (e.borrower === label || e.provider === label) && e.type !== "register" && e.type !== "score")
    .toReversed()
    .slice(0, 2);

const describe = (e: LedgerEntry, label: string): { icon: IconName; tone: string; text: string } => {
  if (e.type === "loan")
    return e.borrower === label
      ? { icon: "arrow", tone: "text-fg", text: `Borrowed ${hbar(e.amount)} → ${e.provider}` }
      : { icon: "bolt", tone: "text-ok", text: `Paid ${hbar(e.amount)} for ${e.borrower}` };
  if (e.type === "repay") return { icon: "check", tone: "text-ok", text: `Repaid ${hbar(e.amount)} + ${hbar(e.fee ?? 0)} fee` };
  if (e.type === "default") return { icon: "alert", tone: "text-bad", text: `Defaulted on ${hbar(e.amount)}` };
  if (e.type === "input") return { icon: "bolt", tone: "text-ok", text: `Sold risk score to x407 · ${hbar(e.amount)}` };
  return { icon: "x", tone: "text-bad", text: "Loan rejected · anti-wash" };
};

export function NetworkCanvas({ selected, layer, onSelect }: { selected: string; layer: Layer; onSelect: (label: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const manual = useRef(false);
  const [scale, setScale] = useState(1);

  const fit = () => {
    const w = box.current?.clientWidth ?? W;
    setScale(Math.min(1, Math.max(0.45, (w - 32) / W)));
  };

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      if (manual.current) return;
      const w = el.clientWidth;
      setScale(Math.min(1, Math.max(0.45, (w - 32) / W)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const zoom = (d: number) => {
    manual.current = true;
    setScale((s) => Math.min(1.5, Math.max(0.4, +(s + d).toFixed(2))));
  };

  const self = findAgent("agent")!;

  return (
    <div className="relative min-h-[420px] min-w-0 flex-1">
      <div ref={box} className="dotted absolute inset-0 overflow-auto">
        <div style={{ width: W * scale, height: H * scale }} className="mx-auto">
          <div style={{ width: W, height: H, transform: `scale(${scale})`, transformOrigin: "0 0" }} className="relative">
            <svg width={W} height={H} className="absolute inset-0 text-edge" aria-hidden>
              <defs>
                <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                  <path d="M0 0 10 5 0 10z" fill="var(--accent)" />
                </marker>
              </defs>
              <g stroke="currentColor" strokeWidth={1.5} fill="none">
                <path d={`M${CX} 52V${SELF_Y}M${CX} ${SELF_Y + SELF_H}V${BUS_Y}M${mid(0)} ${BUS_Y}H${mid(children.length - 1)}`} />
                {children.map((_, i) => (
                  <path key={i} d={`M${mid(i)} ${BUS_Y}V${CHILD_Y}`} />
                ))}
                {layer === "credit" &&
                  children.map((a, i) => {
                    const n = activity(a.label).length;
                    if (!n) return null;
                    return <path key={a.label} d={`M${mid(i)} ${CHILD_Y + CHILD_H}V${ACT_Y}${n > 1 ? `M${mid(i)} ${ACT_Y + ACT_H}V${ACT_Y + ACT_STEP}` : ""}`} />;
                  })}
              </g>
              {layer === "market" &&
                pairs.map((p) => {
                  const x1 = mid(children.indexOf(p.seller));
                  const x2 = mid(children.indexOf(p.buyer));
                  const y = CHILD_Y + CHILD_H;
                  return <path key={p.seller.label + p.buyer.label} d={`M${x1} ${y}C${x1} ${y + 130},${x2} ${y + 130},${x2} ${y + 6}`} stroke="var(--accent)" strokeWidth={1.5} strokeDasharray="5 5" fill="none" markerEnd="url(#arrow)" />;
                })}
            </svg>

            <div className="absolute top-6 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-line bg-panel px-3 py-1 text-[10px] tracking-wider text-muted uppercase" style={{ left: CX }}>
              <EnsLogo className="size-3.5" /> credit.x407.eth · ENS Sepolia
            </div>

            <button
              onClick={() => onSelect("agent")}
              aria-pressed={selected === "agent"}
              className={`absolute rounded-xl border bg-panel p-3 text-left shadow-sm transition hover:shadow-md ${selected === "agent" ? "border-accent ring-2 ring-accent/25" : "border-line"}`}
              style={{ left: CX - SELF_W / 2, top: SELF_Y, width: SELF_W, height: SELF_H }}
            >
              <div className="flex items-center gap-2.5">
                <span className="grid size-9 place-items-center rounded-lg bg-fg font-mono text-xs font-bold text-bg">x4</span>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold">x407 Credit Agent</div>
                  <div className="truncate font-mono text-[11px] text-muted">{self.name}</div>
                </div>
                <StatusDot status="active" />
              </div>
              <div className="mt-3 flex gap-1.5 font-mono text-[10px] whitespace-nowrap text-muted">
                <span className="rounded border border-line px-1.5 py-0.5">{hbar(x407Balance)}</span>
                <span className="rounded border border-line px-1.5 py-0.5 text-ok">+{hbar(m.net)} margin</span>
                <span className="rounded border border-line px-1.5 py-0.5">ERC-8004 #{ERC8004.agentId}</span>
              </div>
            </button>

            {children.map((a, i) => (
              <AgentNode key={a.label} agent={a} x={left(i)} selected={selected === a.label} onSelect={onSelect} />
            ))}

            {layer === "credit" &&
              children.map((a, i) =>
                activity(a.label).map((e, k) => {
                  const d = describe(e, a.label);
                  return (
                    <div key={e.id} className="absolute flex items-center gap-2.5 rounded-lg border border-line bg-panel px-3 shadow-sm" style={{ left: left(i), top: ACT_Y + k * ACT_STEP, width: NODE_W, height: ACT_H }}>
                      <span className={`relative grid size-7 shrink-0 place-items-center rounded-md bg-surface ${d.tone}`}>
                        <Icon name={d.icon} className="size-3.5" />
                        <HederaLogo className="absolute -right-1 -bottom-1 size-3 rounded-full bg-panel text-fg" />
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-medium">{d.text}</div>
                        <TxLink tx={e.txId} />
                      </div>
                    </div>
                  );
                }),
              )}

            {layer === "market" &&
              pairs.map((p) => {
                const x = (mid(children.indexOf(p.seller)) + mid(children.indexOf(p.buyer))) / 2;
                const o = p.seller.offer!;
                return (
                  <div key={p.seller.label} className="absolute -translate-x-1/2 rounded-lg border border-accent/40 bg-accent-soft px-2.5 py-1.5 text-center shadow-sm" style={{ left: x, top: CHILD_Y + CHILD_H + 84 }}>
                    <div className="text-[11px] font-medium text-accent">{o.title}</div>
                    <div className="font-mono text-[10px] text-muted">
                      {p.seller.label} → {p.buyer.label}
                      {o.priceHbar !== undefined && ` · ${hbar(o.priceHbar)}`}
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      </div>

      <div className="pointer-events-none absolute inset-x-3 bottom-3 flex items-end justify-between gap-3">
        <div className="pointer-events-auto rounded-lg border border-line bg-panel/90 px-3 py-2 text-[11px] text-muted backdrop-blur">
          {layer === "credit" ? (
            <span className="flex items-center gap-2">
              <span className="h-px w-5 bg-edge" /> ENS subtree · latest HCS activity per agent
            </span>
          ) : (
            <span className="flex items-center gap-2">
              <span className="w-5 border-t border-dashed border-accent" /> offer → want match, read from ENS records
            </span>
          )}
        </div>
        <div className="pointer-events-auto flex items-center rounded-lg border border-line bg-panel shadow-sm">
          <button onClick={() => zoom(-0.1)} className="grid size-8 place-items-center hover:bg-surface" aria-label="Zoom out">
            <Icon name="minus" className="size-4" />
          </button>
          <span className="w-12 text-center font-mono text-[11px] tabular-nums">{Math.round(scale * 100)}%</span>
          <button onClick={() => zoom(0.1)} className="grid size-8 place-items-center hover:bg-surface" aria-label="Zoom in">
            <Icon name="plus" className="size-4" />
          </button>
          <button
            onClick={() => {
              manual.current = false;
              fit();
            }}
            className="grid size-8 place-items-center border-l border-line hover:bg-surface"
            aria-label="Fit to screen"
          >
            <Icon name="fit" className="size-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

function AgentNode({ agent, x, selected, onSelect }: { agent: Agent; x: number; selected: boolean; onSelect: (label: string) => void }) {
  const util = agent.limit ? Math.round((agent.used / agent.limit) * 100) : 100;
  const bad = agent.status === "defaulted";
  return (
    <div className="absolute" style={{ left: x, top: CHILD_Y, width: NODE_W }}>
      {bad && (
        <div className="absolute inset-x-0 -top-6 flex h-6 items-center gap-1.5 rounded-t-lg border border-b-0 border-bad/30 bg-bad-soft px-2 text-[11px] text-bad">
          <Icon name="alert" className="size-3" /> Defaulted · subname pruned
        </div>
      )}
      <button
        onClick={() => onSelect(agent.label)}
        aria-pressed={selected}
        className={`flex w-full flex-col justify-between border bg-panel p-3 text-left shadow-sm transition hover:shadow-md ${bad ? "rounded-b-xl rounded-t-none" : "rounded-xl"} ${selected ? "border-accent ring-2 ring-accent/25" : bad ? "border-bad/30" : "border-line"}`}
        style={{ height: CHILD_H }}
      >
        <div className="flex items-start gap-2.5">
          <Avatar agent={agent} size={34} />
          <div className="min-w-0 flex-1">
            <div className="truncate font-mono text-[13px] font-medium">{agent.label}</div>
            <div className="truncate text-[11px] text-muted">{agent.team}</div>
          </div>
          <span className="grid size-6 place-items-center rounded-md border border-line">
            <StatusDot status={agent.status} />
          </span>
        </div>
        <div className="flex gap-1 font-mono text-[10px] whitespace-nowrap text-muted">
          <span className="rounded border border-line px-1.5 py-0.5">limit {hbar(agent.limit)}</span>
          <span className={`rounded border border-line px-1.5 py-0.5 ${util >= 100 ? "text-bad" : ""}`}>{util}% used</span>
          <span className="rounded border border-line px-1.5 py-0.5">score {agent.score}</span>
        </div>
      </button>
    </div>
  );
}
