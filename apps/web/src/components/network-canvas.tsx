"use client";

import { useEffect, useRef, useState } from "react";
import { margin, matches } from "@/lib/credit";
import { findIn, formatUsdUnits, resolveCircleAgent, shortAddress } from "@/lib/data/types";
import type { Agent, LedgerEntry } from "@/lib/mock";
import { useData } from "./data";
import { EnsLogo, HederaLogo } from "./brand";
import { EntryDialog } from "./entry-dialog";
import { Icon, type IconName } from "./icons";
import { Avatar, hbar, StatusDot, TxLink, Hbar } from "./ui";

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
const MIN = 0.3;
const MAX = 2.5;

const H = 560;
const left = (i: number) => PAD + i * STEP;
const mid = (i: number) => left(i) + NODE_W / 2;
const activityOf = (ledger: LedgerEntry[], label: string) =>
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
  if (e.reason?.startsWith("review ")) return { icon: "chevron", tone: "text-accent", text: `Limit review · ${e.reason.split(" ")[1]}` };
  if (e.reason?.startsWith("pricing ")) return { icon: "bolt", tone: "text-warn", text: "Adaptive pricing change" };
  return { icon: "x", tone: "text-bad", text: "Loan rejected" };
};

export function NetworkCanvas({ selected, layer, onSelect }: { selected: string; layer: Layer; onSelect: (label: string) => void }) {
  const { agents, ledger, hcsFees, balance, erc8004, mode, circle } = useData();
  const children = agents.filter((a) => !a.isSelf);
  const W = PAD * 2 + Math.max(0, children.length - 1) * STEP + Math.max(NODE_W, SELF_W);
  const CX = children.length ? PAD + ((children.length - 1) * STEP + NODE_W) / 2 : W / 2;
  const pairs = matches(agents);
  const self = findIn(agents, "agent")!;

  const anchorOf = (a: Agent) => {
    if (a.isSelf) return { x: CX, y: SELF_Y + SELF_H };
    const idx = children.indexOf(a);
    return idx >= 0 ? { x: mid(idx), y: CHILD_Y + CHILD_H } : null;
  };

  type CircleArc = { key: string; from: Agent; to: Agent; title: string; detail: string };
  const circleArcs: CircleArc[] = [];
  if (mode === "live" && circle) {
    const pushArc = (key: string, fromAddr: string, toAddr: string, title: string, amount: string) => {
      const from = resolveCircleAgent(fromAddr, agents, circle.members);
      const to = resolveCircleAgent(toAddr, agents, circle.members);
      if (!from || !to || from === to || !anchorOf(from) || !anchorOf(to)) return;
      circleArcs.push({
        key,
        from,
        to,
        title,
        detail: `${from.isSelf ? "x407" : from.label} → ${to.isSelf ? "x407" : to.label} · ${formatUsdUnits(amount)} mUSD`,
      });
    };
    if (circle.matches.length > 0) {
      circle.matches.forEach((m, mi) =>
        m.legs.forEach((l, li) => pushArc(`match:${mi}:${li}`, l.debtor, l.creditor, "Barter match", l.amount)),
      );
    } else if (circle.report?.cycles.length) {
      circle.report.cycles.forEach((c, ci) =>
        c.members.forEach((addr, i) => {
          const next = c.members[(i + 1) % c.members.length]!;
          pushArc(`cycle:${ci}:${i}:${shortAddress(addr)}`, addr, next, `Cleared #${circle.report!.epoch}`, c.amount);
        }),
      );
    }
  }
  const m = margin(ledger, hcsFees);
  const activity = (label: string) => activityOf(ledger, label);
  const wrap = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const manual = useRef(false);
  const drag = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);
  const [view, setView] = useState({ s: 1, x: 0, y: 0 });
  const [full, setFull] = useState(false);
  const [grabbing, setGrabbing] = useState(false);
  const [entry, setEntry] = useState<LedgerEntry | null>(null);

  const fitView = (el: HTMLElement) => {
    const s = Math.min(1, Math.max(MIN, Math.min((el.clientWidth - 32) / W, (el.clientHeight - 32) / H)));
    return { s, x: (el.clientWidth - W * s) / 2, y: 16 };
  };

  const fit = () => {
    manual.current = false;
    if (box.current) setView(fitView(box.current));
  };

  const zoomAt = (factor: number, px: number, py: number) => {
    manual.current = true;
    setView((v) => {
      const s = Math.min(MAX, Math.max(MIN, v.s * factor));
      const k = s / v.s;
      return { s, x: px - (px - v.x) * k, y: py - (py - v.y) * k };
    });
  };

  const zoom = (factor: number) => {
    const el = box.current;
    if (el) zoomAt(factor, el.clientWidth / 2, el.clientHeight / 2);
  };

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      if (!manual.current) setView(fitView(el));
    });
    ro.observe(el);
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const mouseWheel = e.deltaMode === 1 || (e.deltaX === 0 && Math.abs(e.deltaY) >= 50 && Number.isInteger(e.deltaY));
      if (e.ctrlKey || e.metaKey || mouseWheel) {
        const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
        manual.current = true;
        setView((v) => {
          const s = Math.min(MAX, Math.max(MIN, v.s * factor));
          const k = s / v.s;
          const px = e.clientX - r.left;
          const py = e.clientY - r.top;
          return { s, x: px - (px - v.x) * k, y: py - (py - v.y) * k };
        });
      } else {
        manual.current = true;
        setView((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
      }
    };
    const onFull = () => setFull(document.fullscreenElement === wrap.current);
    el.addEventListener("wheel", onWheel, { passive: false });
    document.addEventListener("fullscreenchange", onFull);
    return () => {
      ro.disconnect();
      el.removeEventListener("wheel", onWheel);
      document.removeEventListener("fullscreenchange", onFull);
    };
    // Re-fit when the number of borrowers changes the canvas width.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [W]);

  const toggleFull = () => {
    manual.current = false;
    if (document.fullscreenElement) document.exitFullscreen();
    else wrap.current?.requestFullscreen();
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("button, a")) return;
    drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
    e.currentTarget.setPointerCapture(e.pointerId);
    setGrabbing(true);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    manual.current = true;
    setView((v) => ({ ...v, x: d.vx + e.clientX - d.x, y: d.vy + e.clientY - d.y }));
  };

  const onPointerUp = () => {
    drag.current = null;
    setGrabbing(false);
  };

  return (
    <div ref={wrap} className="relative min-h-[420px] min-w-0 flex-1 bg-bg">
      <div
        ref={box}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        className={`dotted absolute inset-0 touch-none overflow-hidden select-none ${grabbing ? "cursor-grabbing" : "cursor-grab"}`}
        style={{ backgroundPosition: `${view.x}px ${view.y}px`, backgroundSize: `${16 * view.s}px ${16 * view.s}px` }}
      >
        <div>
          <div style={{ width: W, height: H, transform: `translate(${view.x}px, ${view.y}px) scale(${view.s})`, transformOrigin: "0 0" }} className="relative">
            <svg width={W} height={H} className="absolute inset-0 text-edge" aria-hidden>
              <defs>
                <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                  <path d="M0 0 10 5 0 10z" fill="var(--accent)" />
                </marker>
              </defs>
              <g stroke="currentColor" strokeWidth={1.5} fill="none">
                <path d={`M${CX} 52V${SELF_Y}M${CX} ${SELF_Y + SELF_H}V${BUS_Y}M${mid(0)} ${BUS_Y}H${mid(Math.max(0, children.length - 1))}`} />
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
              {layer === "market" &&
                circleArcs.map((arc) => {
                  const a1 = anchorOf(arc.from)!;
                  const a2 = anchorOf(arc.to)!;
                  const cy = Math.max(a1.y, a2.y) + 120;
                  return <path key={arc.key} d={`M${a1.x} ${a1.y}C${a1.x} ${cy},${a2.x} ${cy},${a2.x} ${a2.y + 6}`} stroke="var(--accent)" strokeWidth={1.5} strokeDasharray="5 5" fill="none" markerEnd="url(#arrow)" />;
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
                <Avatar agent={self} size={36} />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold">x407 Credit Agent</div>
                  <div className="truncate font-mono text-[11px] text-muted">{self.name}</div>
                </div>
                <StatusDot status="active" />
              </div>
              <div className="mt-3 flex gap-1.5 font-mono text-[10px] whitespace-nowrap text-muted">
                <span className="rounded border border-line px-1.5 py-0.5"><Hbar n={balance} /></span>
                <span className={`rounded border border-line px-1.5 py-0.5 ${m.net >= 0 ? "text-ok" : "text-bad"}`}>{m.net >= 0 ? "+" : ""}<Hbar n={m.net} /> margin</span>
                <span className="rounded border border-line px-1.5 py-0.5">ERC-8004 {erc8004.agentId ? `#${erc8004.agentId}` : "pending"}</span>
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
                    <div key={e.id} className="group absolute flex items-center gap-2.5 rounded-lg border border-line bg-panel px-3 shadow-sm transition hover:border-accent hover:shadow-md" style={{ left: left(i), top: ACT_Y + k * ACT_STEP, width: NODE_W, height: ACT_H }}>
                      <button onClick={() => setEntry(e)} className="absolute inset-0 rounded-lg" aria-label={`Details: ${d.text}`} />
                      <span className={`relative grid size-7 shrink-0 place-items-center rounded-md bg-surface ${d.tone}`}>
                        <Icon name={d.icon} className="size-3.5" />
                        <HederaLogo className="absolute -right-1 -bottom-1 size-3 rounded-full bg-panel text-fg" />
                      </span>
                      <div className="pointer-events-none min-w-0">
                        <div className="truncate text-xs font-medium group-hover:text-accent">{d.text}</div>
                        <span className="relative [&_a]:pointer-events-auto">
                          <TxLink tx={e.txId} />
                        </span>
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
            {layer === "market" &&
              circleArcs.map((arc, i) => {
                const a1 = anchorOf(arc.from)!;
                const a2 = anchorOf(arc.to)!;
                const x = (a1.x + a2.x) / 2;
                const top = CHILD_Y + CHILD_H + (pairs.length ? 36 : 84) + i * 44;
                return (
                  <div key={arc.key} className="absolute -translate-x-1/2 rounded-lg border border-accent/40 bg-accent-soft px-2.5 py-1.5 text-center shadow-sm" style={{ left: x, top }}>
                    <div className="text-[11px] font-medium text-accent">{arc.title}</div>
                    <div className="font-mono text-[10px] text-muted">{arc.detail}</div>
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
              <span className="h-px w-5 bg-edge" /> ENS subtree · latest HCS activity per agent · pinch or scroll to zoom, drag to pan
            </span>
          ) : (
            <span className="flex items-center gap-2">
              <span className="w-5 border-t border-dashed border-accent" /> {mode === "live" && circle ? "offer → want match & live circle clearing" : "offer → want match, read from ENS records"}
            </span>
          )}
        </div>
        <div className="pointer-events-auto flex items-center rounded-lg border border-line bg-panel shadow-sm">
          <button onClick={() => zoom(1 / 1.2)} className="grid size-8 place-items-center hover:bg-surface" aria-label="Zoom out">
            <Icon name="minus" className="size-4" />
          </button>
          <span className="w-12 text-center font-mono text-[11px] tabular-nums">{Math.round(view.s * 100)}%</span>
          <button onClick={() => zoom(1.2)} className="grid size-8 place-items-center hover:bg-surface" aria-label="Zoom in">
            <Icon name="plus" className="size-4" />
          </button>
          <button
            onClick={fit}
            className="grid size-8 place-items-center border-l border-line hover:bg-surface"
            aria-label="Fit to screen"
          >
            <Icon name="fit" className="size-4" />
          </button>
          <button onClick={toggleFull} className="grid size-8 place-items-center border-l border-line hover:bg-surface" aria-label={full ? "Exit fullscreen" : "Fullscreen"}>
            <Icon name={full ? "shrink" : "expand"} className="size-4" />
          </button>
        </div>
      </div>
      <EntryDialog entry={entry} onClose={() => setEntry(null)} />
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
          <Icon name="alert" className="size-3" /> Credit: defaulted · subname pruned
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
          <span className="rounded border border-line px-1.5 py-0.5">limit <Hbar n={agent.limit} /></span>
          <span className={`rounded border border-line px-1.5 py-0.5 ${util >= 100 ? "text-bad" : ""}`}>{util}% used</span>
          <span className="rounded border border-line px-1.5 py-0.5">score {agent.score}</span>
        </div>
      </button>
    </div>
  );
}
