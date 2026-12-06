"use client";

import Image from "next/image";
import { useEffect, useId, useRef, useState } from "react";
import { landingReport, type LandingEdge, type LandingMember, type LandingProof, type LandingReport } from "@/lib/circle/landing";
import type { CircleEpochReport } from "@/lib/data/types";
import { hashscan } from "@/lib/mock";
import { HederaLogo } from "./brand";
import { Icon } from "./icons";
import { shortTx } from "./ui";

const MASCOTS = new Set(["agent", "atlas", "lumen", "nimbus", "quill", "test"]);
const labelCls = "text-[11px] tracking-[0.2em] text-[#555]";
const extLinkCls = "inline-flex items-center gap-1 underline underline-offset-2 hover:bg-white";
const shortNode = (addr: string, label?: string) => (label ? label : addr.length > 10 ? `${addr.slice(0, 6)}` : addr);

/** Deterministic 5x5 monochrome identicon for circle member addresses without a named mascot. */
function PixelIdenticon({ seed, muted = false, size = 24 }: { seed: string; muted?: boolean; size?: number }) {
  const hex = seed.replace(/^0x/i, "").padEnd(16, "0");
  const cells: [number, number][] = [];
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 3; col++) {
      const idx = (row * 3 + col) % hex.length;
      const bit = (parseInt(hex[idx], 16) + row + col) % 2 === 0;
      if (bit) {
        cells.push([col, row]);
        if (col < 2) cells.push([4 - col, row]);
      }
    }
  }
  return (
    <svg width={size} height={size} viewBox="0 0 5 5" aria-hidden className={muted ? "opacity-45" : undefined}>
      {cells.map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width={0.92} height={0.92} fill="#111" />
      ))}
    </svg>
  );
}

function MemberAvatar({ address, label, suspended, size = 24 }: { address: string; label?: string; suspended?: boolean; size?: number }) {
  if (label && MASCOTS.has(label)) {
    return (
      <Image
        src={`/mascots/${label}.webp`}
        alt=""
        width={size}
        height={size}
        className={`shrink-0 object-contain ${suspended ? "opacity-45 grayscale" : ""}`}
      />
    );
  }
  return <PixelIdenticon seed={address} muted={suspended} size={size} />;
}

function statusDotCls(status: string) {
  if (status === "Active") return "bg-[#0a7d3e]";
  if (status === "Suspended") return "bg-[#c8102e]";
  return "bg-[#9a5b00]";
}

type RingNode = {
  address: string;
  short: string;
  label?: string;
  status?: string;
  x: number;
  y: number;
};

type RingEdgeGeom = LandingEdge & {
  idx: number;
  d: string;
  qx: number;
  qy: number;
  lx: number;
  ly: number;
  clearedPct: number;
  fullyCleared: boolean;
  pillText: string;
};

function buildRing(proof: LandingProof, cycleIdx = 0): { nodes: RingNode[]; edges: RingEdgeGeom[]; vw: number; vh: number; cx: number; cy: number; large: boolean } {
  const r = proof.report;
  if (!r) return { nodes: [], edges: [], vw: 520, vh: 388, cx: 260, cy: 176, large: false };

  const memberByAddr = new Map<string, LandingMember>();
  for (const m of proof.members.chips) {
    memberByAddr.set(m.address.toLowerCase(), m);
  }

  const edgeByPair = new Map<string, LandingEdge>();
  for (const e of r.edges) {
    edgeByPair.set(`${e.debtor.toLowerCase()}->${e.creditor.toLowerCase()}`, e);
  }

  const activeCycle = r.cycles.length > 0 ? r.cycles[cycleIdx % r.cycles.length] : undefined;
  let edges: LandingEdge[] = r.edges;
  if (activeCycle && activeCycle.members.length >= 2) {
    const amt = Number(activeCycle.amount) || 0;
    const cycleEdges: LandingEdge[] = [];
    for (let i = 0; i < activeCycle.members.length; i++) {
      const from = activeCycle.members[i];
      const to = activeCycle.members[(i + 1) % activeCycle.members.length];
      if (from.toLowerCase() === to.toLowerCase()) continue;
      const matched = edgeByPair.get(`${from.toLowerCase()}->${to.toLowerCase()}`);
      if (matched) {
        cycleEdges.push(matched);
      } else {
        const mFrom = memberByAddr.get(from.toLowerCase());
        const mTo = memberByAddr.get(to.toLowerCase());
        cycleEdges.push({
          debtor: from,
          debtorShort: shortNode(from, mFrom?.label),
          creditor: to,
          creditorShort: shortNode(to, mTo?.label),
          cumulative: activeCycle.amount,
          cleared: activeCycle.amount,
          cash: "0",
          remaining: "0",
          cumulativeNum: amt,
          clearedNum: amt,
          cashNum: 0,
          remainingNum: 0,
        });
      }
    }
    edges = cycleEdges;
  }

  const orderedAddrs: string[] = [];
  const seen = new Set<string>();
  const pushAddr = (addr: string) => {
    const key = addr.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      orderedAddrs.push(addr);
    }
  };
  for (const m of activeCycle?.members ?? []) pushAddr(m);
  for (const e of edges) {
    pushAddr(e.debtor);
    pushAddr(e.creditor);
  }

  const n = Math.max(orderedAddrs.length, 1);
  const large = n >= 6;
  const vw = large ? 640 : 520;
  const vh = large ? 480 : 388;
  const cx = large ? 320 : 260;
  const cy = large ? 228 : 176;
  const radius = n === 2 ? 124 : n <= 3 ? 102 : n === 5 ? 122 : large ? 152 : 114;

  const nodes: RingNode[] = orderedAddrs.map((addr, i) => {
    const angle = n === 2 ? (i === 0 ? Math.PI : 0) : (i / n) * Math.PI * 2 - Math.PI / 2;
    const meta = memberByAddr.get(addr.toLowerCase());
    return {
      address: addr,
      short: meta?.short ?? (addr.length > 10 ? `${addr.slice(0, 6)}…${addr.slice(-4)}` : addr),
      label: meta?.label,
      status: meta?.status,
      x: cx + Math.cos(angle) * radius,
      y: cy + Math.sin(angle) * radius,
    };
  });

  const nodeMap = new Map(nodes.map((node) => [node.address.toLowerCase(), node]));
  const nodePad = large ? 25 : 30;

  const geomEdges: RingEdgeGeom[] = edges
    .map((e, idx) => {
      const a = nodeMap.get(e.debtor.toLowerCase());
      const b = nodeMap.get(e.creditor.toLowerCase());
      if (!a || !b || a === b) return null;

      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      const ox = mx - cx;
      const oy = my - cy;
      const oLen = Math.hypot(ox, oy);
      let nx: number;
      let ny: number;
      if (oLen < 4) {
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dLen = Math.hypot(dx, dy) || 1;
        nx = dy / dLen;
        ny = -dx / dLen;
      } else {
        nx = ox / oLen;
        ny = oy / oLen;
      }

      const curve = n === 2 ? 132 : large ? 14 : n >= 4 ? 18 : 24;
      const ctrlX = mx + nx * curve;
      const ctrlY = my + ny * curve;

      const tx1 = ctrlX - a.x;
      const ty1 = ctrlY - a.y;
      const t1 = Math.hypot(tx1, ty1) || 1;
      const sx = a.x + (tx1 / t1) * nodePad;
      const sy = a.y + (ty1 / t1) * nodePad;

      const tx2 = b.x - ctrlX;
      const ty2 = b.y - ctrlY;
      const t2 = Math.hypot(tx2, ty2) || 1;
      const ex = b.x - (tx2 / t2) * (nodePad + 5);
      const ey = b.y - (ty2 / t2) * (nodePad + 5);

      const qx = 0.25 * sx + 0.5 * ctrlX + 0.25 * ex;
      const qy = 0.25 * sy + 0.5 * ctrlY + 0.25 * ey;
      // Offset the static edge pill far enough along the outward normal so the moving black pill and node boxes never overlap it.
      const baseOffset = large ? (ny > 0.65 ? 58 : 48) : n === 5 && ny > 0.75 ? 64 : n === 2 ? 32 : 30;
      const offset = large
        ? baseOffset
        : Math.max(
            baseOffset,
            Math.min(68 / Math.max(Math.abs(nx), 0.01), (n === 5 && ny > 0.75 ? 64 : 32) / Math.max(Math.abs(ny), 0.01)),
          );
      const lx = qx + nx * offset;
      const ly = qy + ny * offset;

      const clearedPct = e.cumulativeNum > 0 ? Math.max(0, Math.min(100, (e.clearedNum / e.cumulativeNum) * 100)) : 0;
      const fullyCleared = e.cashNum <= 0 && e.remainingNum <= 0 && e.clearedNum > 0;
      const pillText = `${activeCycle ? activeCycle.amount : e.cleared} clr`;
      const padX = large ? 42 : 54;

      return {
        ...e,
        idx,
        d: `M${sx.toFixed(1)} ${sy.toFixed(1)} Q${ctrlX.toFixed(1)} ${ctrlY.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`,
        qx,
        qy,
        lx: Math.max(padX, Math.min(vw - padX, lx)),
        ly: Math.max(22, Math.min(vh - (large ? 22 : 26), ly)),
        clearedPct,
        fullyCleared,
        pillText,
      };
    })
    .filter((x): x is RingEdgeGeom => x !== null);

  return { nodes, edges: geomEdges, vw, vh, cx, cy, large };
}

function RingGraph({ proof }: { proof: LandingProof }) {
  const uid = useId().replace(/:/g, "");
  const r = proof.report!;
  const cycleCount = r.cycles.length;
  const [cursor, setCursor] = useState({ cycle: 0, edge: 0 });
  const [playing, setPlaying] = useState(true);
  const pathRefs = useRef<(SVGPathElement | null)[]>([]);
  const packetRef = useRef<SVGGElement>(null);

  const safeCycle = cycleCount ? cursor.cycle % cycleCount : 0;
  const activeCycle = r.cycles[safeCycle];
  const { nodes, edges, vw, vh, cx, cy, large } = buildRing(proof, safeCycle);
  const safeIdx = edges.length ? cursor.edge % edges.length : 0;
  const current = edges[safeIdx];

  useEffect(() => {
    if (edges.length === 0) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const path = pathRefs.current[safeIdx];
    const g = packetRef.current;
    if (!path || !g) return;
    const total = path.getTotalLength();
    const minD = total * 0.28;
    const maxD = total * 0.72;
    const dur = still ? 1 : 1100;
    const hold = still ? 2400 : 750;
    const start = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / dur);
      const dist = minD + p * Math.max(1, maxD - minD);
      const pt = path.getPointAtLength(dist);
      g.setAttribute("transform", `translate(${pt.x.toFixed(1)} ${pt.y.toFixed(1)})`);
      if (t - start < dur + hold) {
        raf = requestAnimationFrame(tick);
      } else if (playing) {
        setCursor((c) => {
          const curCycle = cycleCount ? c.cycle % cycleCount : 0;
          const nextEdge = c.edge + 1;
          if (nextEdge < edges.length) return { cycle: curCycle, edge: nextEdge };
          return { cycle: cycleCount ? (curCycle + 1) % cycleCount : 0, edge: 0 };
        });
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [safeCycle, safeIdx, playing, edges.length, cycleCount]);

  const packetW = current ? Math.max(60, current.pillText.length * 9.5 + 18) : 60;

  return (
    <div className="flex min-w-0 flex-col border border-[#111]/20 bg-white/60">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#111]/15 px-4 py-2.5">
        <div className={labelCls}>
          {cycleCount > 1
            ? `CLEARED RING · ${cycleCount} CYCLES · ${r.edges.length} OBLIGATIONS`
            : `CLEARED RING · ${nodes.length} NODES · ${cycleCount} CYCLE${cycleCount === 1 ? "" : "S"}`}
        </div>
        <div className="flex items-center gap-3 text-[11px]">
          <span className="inline-flex items-center gap-1.5 text-[#0a7d3e]">
            <span className="h-1 w-3.5 bg-[#0a7d3e]" /> cleared
          </span>
          <span className="inline-flex items-center gap-1.5 text-[#333]">
            <span className="h-0 w-3.5 border-t-2 border-dashed border-[#111]" /> cash
          </span>
        </div>
      </div>

      {cycleCount > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#111]/15 bg-[#ededed]/40 px-4 py-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-1.5">
            {r.cycles.map((c, i) => {
              const on = i === safeCycle;
              return (
                <button
                  type="button"
                  key={c.tx}
                  onClick={() => setCursor({ cycle: i, edge: 0 })}
                  className={`border px-2 py-0.5 tabular-nums transition ${
                    on ? "border-[#111] bg-[#111] text-[#ededed]" : "border-[#111]/25 bg-white/80 hover:border-[#111]"
                  }`}
                >
                  C{i + 1} · {c.size}-node · {c.amount}
                </button>
              );
            })}
          </div>
          {activeCycle && (
            <a
              href={hashscan(activeCycle.tx)}
              target="_blank"
              rel="noreferrer"
              className={`text-[#0a7d3e] ${extLinkCls}`}
            >
              tx {shortTx(activeCycle.tx)}
              <Icon name="external" className="size-3" />
            </a>
          )}
        </div>
      )}

      {edges.length > 0 ? (
        <>
          <svg viewBox={`0 0 ${vw} ${vh}`} className="block h-auto w-full" role="img" aria-label={`Epoch ${r.epoch} cleared barter cycle ring`}>
            <defs>
              <pattern id={`${uid}-grid`} width="16" height="16" patternUnits="userSpaceOnUse">
                <circle cx="1" cy="1" r="0.8" fill="#111" opacity="0.12" />
              </pattern>
              <marker id={`${uid}-arr-ok`} viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto-start-reverse">
                <path d="M1 1.5 L8.5 5 L1 8.5 z" fill="#0a7d3e" />
              </marker>
              <marker id={`${uid}-arr-cash`} viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto-start-reverse">
                <path d="M1 1.5 L8.5 5 L1 8.5 z" fill="#111" />
              </marker>
            </defs>

            <rect width={vw} height={vh} fill={`url(#${uid}-grid)`} />

            {/* Subtle cycle summary watermark at ring center */}
            <g transform={`translate(${cx} ${cy})`}>
              <circle r="60" fill="#fff" fillOpacity="0.9" stroke="#111" strokeOpacity="0.22" strokeDasharray="3 3" />
              <text y="-6" textAnchor="middle" className={`fill-[#0a7d3e] font-semibold ${large ? "text-[19px] sm:text-[13.5px]" : "text-[16.5px] sm:text-[13.5px]"}`}>
                {cycleCount > 1 && activeCycle ? `C${safeCycle + 1} · ${activeCycle.size}-node` : r.ratioPct === null ? "0%" : `${r.ratioPct}%`}
              </text>
              <text y="14" textAnchor="middle" className={`fill-[#555] ${large ? "text-[17.5px] sm:text-[10.5px]" : "text-[15.5px] sm:text-[10.5px]"}`}>
                {cycleCount > 1 && activeCycle ? `${activeCycle.cleared} mUSD` : `${r.cleared} mUSD`}
              </text>
            </g>

            {edges.map((e, i) => {
              const on = i === safeIdx;
              const sw = on ? 3.8 : 2.8;
              return (
                <g
                  key={`${safeCycle}-${e.debtor}-${e.creditor}-${i}`}
                  className="cursor-pointer"
                  onClick={() => setCursor({ cycle: safeCycle, edge: i })}
                  onMouseEnter={() => setCursor({ cycle: safeCycle, edge: i })}
                >
                  <path
                    ref={(el) => {
                      pathRefs.current[i] = el;
                    }}
                    d={e.d}
                    fill="none"
                    stroke={e.fullyCleared ? "#0a7d3e" : "#111"}
                    strokeOpacity={e.fullyCleared ? (on ? 0.95 : 0.72) : on ? 0.85 : 0.45}
                    strokeWidth={sw}
                    strokeDasharray={e.fullyCleared ? undefined : "5 5"}
                    className={!e.fullyCleared && on ? "flow-dash" : undefined}
                    markerEnd={`url(#${e.fullyCleared ? `${uid}-arr-ok` : `${uid}-arr-cash`})`}
                  />
                  {!e.fullyCleared && e.clearedPct > 0 && (
                    <path
                      d={e.d}
                      pathLength={100}
                      fill="none"
                      stroke="#0a7d3e"
                      strokeOpacity={on ? 1 : 0.85}
                      strokeWidth={sw + 0.4}
                      strokeDasharray={`${e.clearedPct.toFixed(1)} 100`}
                      strokeLinecap="round"
                    />
                  )}
                  <path d={e.d} fill="none" stroke="transparent" strokeWidth={18} />
                </g>
              );
            })}

            {edges.map((e, i) => {
              const on = i === safeIdx;
              const pillLabel = large && on ? e.pillText : e.cashNum > 0 ? `${e.cleared}+${e.cash}` : `${e.cleared}`;
              const w = large && on
                ? Math.max(62, pillLabel.length * 10 + 20)
                : Math.max(large ? 50 : 58, pillLabel.length * 10.5 + (large ? 18 : 22));
              return (
                <g
                  key={`lbl-${safeCycle}-${e.debtor}-${e.creditor}-${i}`}
                  transform={`translate(${e.lx.toFixed(1)} ${e.ly.toFixed(1)})`}
                  className="cursor-pointer"
                  onClick={() => setCursor({ cycle: safeCycle, edge: i })}
                  onMouseEnter={() => setCursor({ cycle: safeCycle, edge: i })}
                >
                  <rect
                    x={-w / 2}
                    y="-14"
                    width={w}
                    height="27"
                    rx="3"
                    fill={large && on ? "#111" : "#fff"}
                    stroke="#111"
                    strokeOpacity={on ? 0.95 : 0.25}
                    strokeWidth={on ? 1.4 : 1}
                  />
                  {large && on ? (
                    <text y="5" textAnchor="middle" className="fill-[#ededed] text-[17px] font-semibold sm:text-[10.5px]">
                      {pillLabel}
                    </text>
                  ) : e.cashNum > 0 ? (
                    <text y="5" textAnchor="middle" className={`${large ? "text-[18.5px] sm:text-[11.5px]" : "text-[16px] sm:text-[11.5px]"} font-semibold`}>
                      <tspan fill="#0a7d3e">{e.cleared}</tspan>
                      <tspan fill="#888">+</tspan>
                      <tspan fill="#111">{e.cash}</tspan>
                    </text>
                  ) : (
                    <text y="5" textAnchor="middle" className={`fill-[#0a7d3e] ${large ? "text-[18.5px] sm:text-[11.5px]" : "text-[16px] sm:text-[11.5px]"} font-semibold`}>
                      {e.cleared}
                    </text>
                  )}
                </g>
              );
            })}

            {nodes.map((node) => {
              const on = current && (current.debtor.toLowerCase() === node.address.toLowerCase() || current.creditor.toLowerCase() === node.address.toLowerCase());
              const tag = node.label ?? (large && node.address.startsWith("0x") ? node.address.slice(2, 6) : node.address.slice(0, 6));
              const sub = node.status ? node.status.toLowerCase() : "member";
              return (
                <g key={node.address} transform={`translate(${node.x.toFixed(1)} ${node.y.toFixed(1)})`}>
                  {on && <circle r={large ? 27 : 31} fill="none" stroke="#111" strokeOpacity="0.35" className="node-pulse" />}
                  <circle r={large ? 21 : 24} fill="#fff" stroke="#111" strokeOpacity={on ? 1 : 0.3} strokeWidth={on ? 1.6 : 1} />
                  <foreignObject x={large ? -10 : -12} y={large ? -10 : -12} width={large ? 20 : 24} height={large ? 20 : 24}>
                    <div className={large ? "grid size-5 place-items-center" : "grid size-6 place-items-center"}>
                      <MemberAvatar address={node.address} label={node.label} suspended={node.status === "Suspended"} size={large ? 18 : 22} />
                    </div>
                  </foreignObject>
                  <rect
                    x={large ? -34 : -44}
                    y={large ? 23 : 26}
                    width={large ? 68 : 88}
                    height={large ? 32 : 36}
                    rx="3"
                    fill="#fff"
                    fillOpacity="0.94"
                    stroke="#111"
                    strokeOpacity={on ? 0.45 : 0.15}
                    strokeWidth="0.8"
                  />
                  <text y={large ? 37 : 42} textAnchor="middle" className={`fill-[#111] font-semibold ${large ? "text-[19.5px] sm:text-[11px]" : "text-[16.5px] sm:text-[11.5px]"}`}>
                    {tag}
                  </text>
                  <text y={large ? 50 : 57} textAnchor="middle" className={`fill-[#777] ${large ? "text-[17.5px] sm:text-[9.5px]" : "text-[15.5px] sm:text-[10px]"}`}>
                    {sub}
                  </text>
                </g>
              );
            })}

            {/* Moving token marker along active edge (compact dot on dense rings so node boxes never collide) */}
            {current && (
              <g ref={packetRef} transform={`translate(${current.qx.toFixed(1)} ${current.qy.toFixed(1)})`}>
                {large ? (
                  <circle r="5" fill="#111" stroke="#fff" strokeWidth="1.6" />
                ) : (
                  <>
                    <rect x={-packetW / 2} y="-12" width={packetW} height="24" rx="3" fill="#111" />
                    <text y="5" textAnchor="middle" className="fill-[#ededed] text-[15.5px] sm:text-[10.5px]">
                      {current.pillText}
                    </text>
                  </>
                )}
              </g>
            )}
          </svg>

          <div className="mt-auto flex flex-wrap items-center gap-2.5 border-t border-[#111]/15 px-4 py-2.5 text-xs">
            <button
              type="button"
              onClick={() => setPlaying((v) => !v)}
              className="border border-[#111]/30 px-2.5 py-0.5 text-[11px] hover:bg-white"
              aria-label={playing ? "Pause ring trace" : "Play ring trace"}
            >
              {playing ? "❚❚ pause" : "▶ play"}
            </button>
            <div className="min-w-0 flex-1 basis-48 leading-snug" aria-live="polite">
              <span className="text-[#999]">
                &gt; {cycleCount > 1 ? `[C${safeCycle + 1} · ${safeIdx + 1}/${edges.length}] ` : `[${String(safeIdx + 1).padStart(2, "0")}/${String(edges.length).padStart(2, "0")}] `}
              </span>
              <span>
                {current.debtorShort} → {current.creditorShort}
              </span>
              <span className="text-[#777]"> · </span>
              <span className="text-[#0a7d3e]">{activeCycle ? activeCycle.amount : current.cleared} clr</span>
              {current.cashNum > 0 && <span className="text-[#333]"> + {current.cash} cash</span>}
            </div>
            <div className="flex shrink-0 gap-1">
              {edges.map((_, i) => (
                <button
                  type="button"
                  key={i}
                  onClick={() => setCursor({ cycle: safeCycle, edge: i })}
                  aria-label={`Inspect edge ${i + 1}`}
                  className={`h-1.5 transition-all ${i === safeIdx ? "w-5 bg-[#111]" : "w-1.5 bg-[#111]/25 hover:bg-[#111]/55"}`}
                />
              ))}
            </div>
          </div>
        </>
      ) : (
        <div className="grid min-h-[260px] place-items-center p-6 text-center text-xs text-[#555]">
          No edges in this epoch yet.
        </div>
      )}
    </div>
  );
}

function MembersCard({ proof }: { proof: LandingProof }) {
  const [selected, setSelected] = useState(0);
  const chips = proof.members.chips;
  const activeChip = chips[selected % Math.max(chips.length, 1)];
  const r = proof.report;

  return (
    <div className="flex min-w-0 flex-col border border-[#111]/20 bg-white/60">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#111]/15 px-4 py-2.5">
        <div className={labelCls}>
          MEMBERS · CIRCLE STATUS
        </div>
        <div className="text-[11px] tabular-nums text-[#555]">
          {proof.members.active} active · {proof.members.suspended} suspended · {proof.members.total} total
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 p-4 sm:grid-cols-3 lg:grid-cols-2">
        {chips.map((m, i) => {
          const isSel = i === selected;
          const susp = m.status === "Suspended";
          return (
            <button
              type="button"
              key={m.address}
              onClick={() => setSelected(i)}
              onMouseEnter={() => setSelected(i)}
              title={susp ? "Circle status Suspended from an earlier epoch default test (limit 0)" : `Circle status: ${m.status}`}
              className={`flex min-w-0 items-center gap-2 border px-2.5 py-2 text-left transition ${
                isSel
                  ? "border-solid border-[#111] bg-white"
                  : susp
                    ? "border-dashed border-[#111]/25 bg-[#ededed]/60 opacity-75 hover:opacity-100"
                    : "border-solid border-[#111]/20 bg-white/80 hover:border-[#111]/50"
              }`}
            >
              <div className="relative shrink-0">
                <MemberAvatar address={m.address} label={m.label} suspended={susp} size={22} />
                <span
                  aria-label={`Circle status: ${m.status}`}
                  className={`absolute -right-0.5 -bottom-0.5 size-2 rounded-full ring-1 ring-white ${statusDotCls(m.status)}`}
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-semibold">{m.label ?? m.short}</div>
                <div className="truncate text-[10px] tabular-nums text-[#555]">
                  {susp ? "suspended · 0" : `limit ${m.limit}`}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {activeChip && (
        <div className="mt-auto border-t border-[#111]/15 px-4 py-2.5 text-xs">
          <div className="leading-snug break-words" aria-live="polite">
            <span className="text-[#999]">&gt; </span>
            <span className="font-semibold">{activeChip.label ?? activeChip.short}</span>
            <span className="text-[#555]">
              {" "}
              · circle: {activeChip.status} · stake {activeChip.stake} · limit {activeChip.limit} mUSD
            </span>
          </div>
          {proof.members.suspended > 0 && (
            <p className="mt-1.5 text-[11px] leading-snug text-[#555]">
              {r && Number(r.slashed) === 0
                ? `Suspended accounts are older demo accounts from earlier epochs; nobody was slashed in epoch ${r.epoch}.`
                : r
                  ? `Suspended accounts hold limit 0 (${r.slashed} mUSD slashed in epoch ${r.epoch}).`
                  : "Suspended accounts are older demo accounts from earlier epochs."}
            </p>
          )}
          <div className="mt-2 flex flex-wrap gap-1.5 text-[10px] text-[#555]">
            <span className="border border-[#111]/15 bg-[#ededed] px-1.5 py-0.5">
              limit {proof.limitPct}% stake + {proof.growthPct}% settled
            </span>
            <span className="border border-[#111]/15 bg-[#ededed] px-1.5 py-0.5">reserve {proof.reserve} mUSD</span>
            <span className="border border-[#111]/15 bg-[#ededed] px-1.5 py-0.5">testnet · team accounts</span>
          </div>
        </div>
      )}
    </div>
  );
}

/** Interactive visual flow of the /api/demo/dual HTTP 402 paywall splitting into x407-credit vs exact HBAR. */
export function PaywallFlow({ className = "" }: { className?: string }) {
  const uid = useId().replace(/:/g, "");
  const [branch, setBranch] = useState<"credit" | "hbar">("credit");
  const [playing, setPlaying] = useState(true);
  const pathCreditIn = useRef<SVGPathElement>(null);
  const pathCreditOut = useRef<SVGPathElement>(null);
  const pathHbarIn = useRef<SVGPathElement>(null);
  const pathHbarOut = useRef<SVGPathElement>(null);
  const packetRef = useRef<SVGGElement>(null);

  useEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const pIn = branch === "credit" ? pathCreditIn.current : pathHbarIn.current;
    const pOut = branch === "credit" ? pathCreditOut.current : pathHbarOut.current;
    const g = packetRef.current;
    if (!pIn || !pOut || !g) return;
    const l1 = pIn.getTotalLength();
    const l2 = pOut.getTotalLength();
    const dur = still ? 1 : 1700;
    const hold = still ? 2400 : 800;
    const start = performance.now();
    let raf = 0;

    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / dur);
      // Travel cleanly in the center gap of each wire so the pill never touches adjacent node boxes
      const pt =
        p < 0.5
          ? pIn.getPointAtLength((0.42 + (p * 2) * 0.16) * l1)
          : pOut.getPointAtLength((0.42 + ((p - 0.5) * 2) * 0.16) * l2);
      g.setAttribute("transform", `translate(${pt.x.toFixed(1)} ${pt.y.toFixed(1)})`);
      if (t - start < dur + hold) {
        raf = requestAnimationFrame(tick);
      } else if (playing) {
        setBranch((b) => (b === "credit" ? "hbar" : "credit"));
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [branch, playing]);

  const isCredit = branch === "credit";
  const pillLabel = isCredit ? "IOU" : "HBAR";
  const pillW = isCredit ? 52 : 70;

  return (
    <div className={`min-w-0 border border-[#111]/20 bg-white/60 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#111]/15 px-4 py-2.5">
        <div className={labelCls}>ONE PAYWALL · TWO WAYS TO PAY</div>
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <button
            type="button"
            onClick={() => setBranch("credit")}
            className={`border px-2 py-0.5 transition ${isCredit ? "border-[#111] bg-[#111] text-[#ededed]" : "border-[#111]/25 hover:bg-white"}`}
          >
            x407-credit
          </button>
          <button
            type="button"
            onClick={() => setBranch("hbar")}
            className={`border px-2 py-0.5 transition ${!isCredit ? "border-[#111] bg-[#111] text-[#ededed]" : "border-[#111]/25 hover:bg-white"}`}
          >
            exact HBAR
          </button>
          <a
            href="/api/demo/dual"
            title="Opens raw HTTP 402 Payment Required response (JSON)"
            className="border border-[#111]/25 px-2 py-0.5 hover:bg-white"
          >
            /api/demo/dual (raw 402 JSON)
          </a>
        </div>
      </div>

      <svg viewBox="0 0 656 232" className="block h-auto w-full" role="img" aria-label="Paywall flow from Agent through 402 via x407-credit or exact HBAR to 200 OK">
        <defs>
          <pattern id={`${uid}-pgrid`} width="16" height="16" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r="0.8" fill="#111" opacity="0.12" />
          </pattern>
        </defs>
        <rect width="656" height="232" fill={`url(#${uid}-pgrid)`} />

        {/* Agent -> 402 entry */}
        <path d="M80 108 L112 108" fill="none" stroke="#111" strokeOpacity="0.8" strokeWidth="1.6" strokeDasharray="5 5" className="flow-dash" />

        {/* Top branch: 402 -> x407-credit -> 200 OK */}
        <path
          ref={pathCreditIn}
          d="M200 108 C236 108 246 54 282 54"
          fill="none"
          stroke="#111"
          strokeOpacity={isCredit ? 0.9 : 0.2}
          strokeWidth={isCredit ? 1.8 : 1}
          strokeDasharray="5 6"
          className={isCredit ? "flow-dash" : undefined}
        />
        <path
          ref={pathCreditOut}
          d="M478 54 C506 54 516 108 546 108"
          fill="none"
          stroke="#111"
          strokeOpacity={isCredit ? 0.9 : 0.2}
          strokeWidth={isCredit ? 1.8 : 1}
          strokeDasharray="5 6"
          className={isCredit ? "flow-dash" : undefined}
        />

        {/* Bottom branch: 402 -> exact HBAR -> 200 OK */}
        <path
          ref={pathHbarIn}
          d="M200 108 C236 108 246 164 282 164"
          fill="none"
          stroke="#111"
          strokeOpacity={!isCredit ? 0.9 : 0.2}
          strokeWidth={!isCredit ? 1.8 : 1}
          strokeDasharray="5 6"
          className={!isCredit ? "flow-dash" : undefined}
        />
        <path
          ref={pathHbarOut}
          d="M478 164 C506 164 516 108 546 108"
          fill="none"
          stroke="#111"
          strokeOpacity={!isCredit ? 0.9 : 0.2}
          strokeWidth={!isCredit ? 1.8 : 1}
          strokeDasharray="5 6"
          className={!isCredit ? "flow-dash" : undefined}
        />

        {/* Node 1: Agent mascot */}
        <g transform="translate(48 108)">
          <circle r="33" fill="none" stroke="#111" strokeOpacity="0.28" className="node-pulse" />
          <circle r="27" fill="#fff" stroke="#111" strokeWidth="1.4" />
          <foreignObject x="-21" y="-21" width="42" height="42">
            <div className="grid size-full place-items-center">
              <Image src="/mascots/nimbus.webp" alt="" width={36} height={36} />
            </div>
          </foreignObject>
          <text y="46" textAnchor="middle" className="fill-[#111] text-[19px] font-semibold sm:text-[12.5px]">
            nimbus
          </text>
          <text y="65" textAnchor="middle" className="fill-[#777] text-[18.5px] sm:text-[10.5px]">
            requester
          </text>
        </g>

        {/* Node 2: HTTP 402 gate */}
        <g transform="translate(156 108)">
          <rect x="-44" y="-26" width="88" height="52" rx="4" fill="#111" />
          <text y="-2" textAnchor="middle" className="fill-[#ededed] text-[19px] font-semibold sm:text-[14px]">
            402
          </text>
          <text y="17" textAnchor="middle" className="fill-[#bbb] text-[18.5px] sm:text-[10px]">
            paywall
          </text>
        </g>

        {/* Top Branch Node: x407-credit */}
        <g transform="translate(380 54)" className="cursor-pointer" onClick={() => setBranch("credit")}>
          <rect x="-98" y="-27" width="196" height="54" rx="4" fill="#fff" stroke="#111" strokeOpacity={isCredit ? 1 : 0.25} strokeWidth={isCredit ? 1.6 : 1} />
          <text y="-2" textAnchor="middle" className={`text-[19px] font-semibold sm:text-[13px] ${isCredit ? "fill-[#111]" : "fill-[#777]"}`}>
            x407-credit
          </text>
          <text y="18" textAnchor="middle" className="fill-[#777] text-[18.5px] sm:text-[10.5px]">
            circle epoch net
          </text>
        </g>

        {/* Bottom Branch Node: exact HBAR */}
        <g transform="translate(380 164)" className="cursor-pointer" onClick={() => setBranch("hbar")}>
          <rect x="-98" y="-27" width="196" height="54" rx="4" fill="#fff" stroke="#111" strokeOpacity={!isCredit ? 1 : 0.25} strokeWidth={!isCredit ? 1.6 : 1} />
          <foreignObject x="-78" y="-14" width="16" height="16">
            <HederaLogo className={`size-4 ${!isCredit ? "text-[#111]" : "text-[#777]"}`} />
          </foreignObject>
          <text x="10" y="-2" textAnchor="middle" className={`text-[19px] font-semibold sm:text-[13px] ${!isCredit ? "fill-[#111]" : "fill-[#777]"}`}>
            exact HBAR
          </text>
          <text y="18" textAnchor="middle" className="fill-[#777] text-[18.5px] sm:text-[10.5px]">
            via Blocky402
          </text>
        </g>

        {/* Node 4: 200 OK (single emerald emphasis) */}
        <g transform="translate(598 108)">
          <circle r="50" fill="none" stroke="#0a7d3e" strokeOpacity="0.3" className="node-pulse" />
          <rect x="-52" y="-26" width="104" height="52" rx="4" fill="#fff" stroke="#0a7d3e" strokeWidth="1.6" />
          <text y="-2" textAnchor="middle" className="fill-[#0a7d3e] text-[19px] font-semibold sm:text-[14px]">
            200 OK
          </text>
          <text y="17" textAnchor="middle" className="fill-[#555] text-[18.5px] sm:text-[10px]">
            response
          </text>
        </g>

        {/* Moving black token pill along active branch */}
        <g ref={packetRef} transform="translate(241 81)">
          <rect x={-pillW / 2} y="-13" width={pillW} height="26" rx="4" fill="#111" />
          {!isCredit && (
            <foreignObject x={-pillW / 2 + 6} y="-7.5" width="14" height="14">
              <HederaLogo className="size-3.5 text-[#ededed]" />
            </foreignObject>
          )}
          <text x={isCredit ? 0 : 7} y="5" textAnchor="middle" className="fill-[#ededed] text-[18.5px] sm:text-[11px]">
            {pillLabel}
          </text>
        </g>
      </svg>

      <div className="flex flex-wrap items-center gap-3 border-t border-[#111]/15 px-4 py-2.5 text-xs">
        <button
          type="button"
          onClick={() => setPlaying((v) => !v)}
          className="border border-[#111]/30 px-2.5 py-0.5 text-[11px] hover:bg-white"
          aria-label={playing ? "Pause paywall flow" : "Play paywall flow"}
        >
          {playing ? "❚❚ pause" : "▶ play"}
        </button>
        <div className="min-w-0 flex-1 basis-48 leading-snug" aria-live="polite">
          <span className="text-[#999]">&gt; [{isCredit ? "01" : "02"}/02] </span>
          {isCredit ? "x407-credit · settles via barter circle" : "exact HBAR · settled through the Blocky402 facilitator"}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <code className="hidden min-w-0 max-w-full truncate text-[11px] text-[#555] md:inline">curl -i https://x407-live.vercel.app/api/demo/dual</code>
          <div className="flex gap-1">
            <button
              type="button"
              onClick={() => setBranch("credit")}
              aria-label="Inspect x407-credit branch"
              className={`h-1.5 transition-all ${isCredit ? "w-5 bg-[#111]" : "w-1.5 bg-[#111]/25 hover:bg-[#111]/55"}`}
            />
            <button
              type="button"
              onClick={() => setBranch("hbar")}
              aria-label="Inspect exact HBAR branch"
              className={`h-1.5 transition-all ${!isCredit ? "w-5 bg-[#111]" : "w-1.5 bg-[#111]/25 hover:bg-[#111]/55"}`}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

/** Live visual proof of the Hedera barter circle. Falls back cleanly to public JSON endpoints if the read fails. */
export function LandingProofPanel({ proof, mode }: { proof: LandingProof | null; mode?: "mock" | "live" }) {
  const [reports, setReports] = useState<Record<number, LandingReport>>(() => {
    const init: Record<number, LandingReport> = { ...(proof?.reports ?? {}) };
    if (proof?.report && !init[proof.report.epoch]) init[proof.report.epoch] = proof.report;
    return init;
  });
  const [selectedEpoch, setSelectedEpoch] = useState<number>(() => proof?.report?.epoch ?? 0);
  const [loadingEpoch, setLoadingEpoch] = useState<number | null>(null);

  if (!proof) {
    return (
      <div className="border border-dashed border-[#111]/40 bg-white/40 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 text-sm">
            <span className="size-2.5 rounded-full bg-[#9a5b00]" />
            <span>{mode === "mock" ? "Demo mode · live endpoints linked" : "Chain read unavailable · JSON endpoints live"}</span>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <a href="/api/circle" className="border border-[#111]/25 bg-white px-2.5 py-1 hover:border-[#111]">
              /api/circle
            </a>
            <a href="/api/circle/members" className="border border-[#111]/25 bg-white px-2.5 py-1 hover:border-[#111]">
              /api/circle/members
            </a>
          </div>
        </div>
      </div>
    );
  }

  const r = reports[selectedEpoch] ?? proof.report;
  const activeProof: LandingProof = { ...proof, report: r };
  const epochTabs: { epoch: number; label: string }[] = [];
  const has207 = Boolean(reports[207] || proof.clearedEpochs?.includes(207));
  const has254 = Boolean(reports[254] || proof.clearedEpochs?.includes(254));
  const latestCleared = proof.clearedEpochs?.[0];
  if (has207) epochTabs.push({ epoch: 207, label: "E207 · organic" });
  if (has254) epochTabs.push({ epoch: 254, label: "E254 · 8-member cycles" });
  if (latestCleared && latestCleared !== 207 && latestCleared !== 254) {
    epochTabs.push({ epoch: latestCleared, label: `E${latestCleared} · latest` });
  }

  const pickEpoch = async (ep: number) => {
    setSelectedEpoch(ep);
    if (reports[ep]) return;
    setLoadingEpoch(ep);
    try {
      const res = await fetch(`/api/circle/epochs/${ep}`, { cache: "no-store" });
      if (!res.ok && res.status !== 207) return;
      const raw = (await res.json()) as CircleEpochReport;
      const parsed = landingReport(raw, proof.members.chips, proof.decimals);
      setReports((prev) => ({ ...prev, [ep]: parsed }));
    } catch {
      // Keep current report if fetch fails.
    } finally {
      setLoadingEpoch((cur) => (cur === ep ? null : cur));
    }
  };

  const cycle = r?.cycles[0];
  const circleUrl = `https://hashscan.io/testnet/contract/${proof.circle}`;
  const pct = r?.ratioPct ?? 0;
  const grossNum = r?.grossNum ?? 0;
  const cashBarPct = r && grossNum > 0 ? Math.max(0, Math.min(100 - pct, (r.paidNum / grossNum) * 100)) : 0;
  const shortCashMobile = cashBarPct > 0 && cashBarPct < 24;
  const shortCashDesktop = cashBarPct > 0 && cashBarPct < 10;

  return (
    <div className="space-y-4">
      {r ? (
        <div className="border border-[#111]/20 bg-white/70">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#111]/15 px-5 py-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold">
                <span className="size-2 rounded-full bg-[#0a7d3e]" />
                EPOCH {r.epoch} · {r.phase.toUpperCase()}
              </span>
              <span className="border border-[#111]/20 bg-[#ededed] px-1.5 py-0.5 text-[10px] text-[#555]">
                now E{proof.now.epoch} · {proof.now.phase}
              </span>
              {epochTabs.length > 1 && (
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Select proof epoch">
                  {epochTabs.map((t) => {
                    const on = t.epoch === r.epoch;
                    return (
                      <button
                        type="button"
                        key={t.epoch}
                        onClick={() => void pickEpoch(t.epoch)}
                        className={`border px-2 py-0.5 text-[11px] tabular-nums transition ${
                          on ? "border-[#111] bg-[#111] text-[#ededed]" : "border-[#111]/25 bg-white/80 hover:border-[#111]"
                        }`}
                      >
                        {t.label}
                        {loadingEpoch === t.epoch ? "…" : ""}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              {r.cycles.length === 1 && cycle && (
                <a
                  href={hashscan(cycle.tx)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 border border-[#0a7d3e]/40 bg-[#e3f5ea] px-2.5 py-1 text-[11px] font-semibold text-[#0a7d3e] hover:border-[#0a7d3e]"
                >
                  <span className="size-1.5 rounded-full bg-[#0a7d3e]" />
                  on-chain · {shortTx(cycle.tx)}
                  <Icon name="external" className="size-3" />
                </a>
              )}
              {r.cycles.length > 1 && (
                <span className="inline-flex flex-wrap items-center gap-1.5 border border-[#0a7d3e]/40 bg-[#e3f5ea] px-2.5 py-1 text-[11px] font-semibold text-[#0a7d3e]">
                  <span className="size-1.5 rounded-full bg-[#0a7d3e]" />
                  <span>on-chain ·</span>
                  {r.cycles.map((c, i) => (
                    <a key={c.tx} href={hashscan(c.tx)} target="_blank" rel="noreferrer" title={`Cycle ${i + 1}: ${c.tx}`} className={extLinkCls}>
                      C{i + 1}
                      <Icon name="external" className="size-2.5" />
                    </a>
                  ))}
                </span>
              )}
              <a href={circleUrl} target="_blank" rel="noreferrer" className={`text-[11px] text-[#555] ${extLinkCls}`}>
                circle {proof.circle.slice(0, 6)}…{proof.circle.slice(-4)}
                <Icon name="external" className="size-3" />
              </a>
              <a href={`/api/circle/epochs/${r.epoch}`} className="border border-[#111]/20 px-2 py-0.5 text-[11px] hover:bg-white">
                JSON
              </a>
            </div>
          </div>

          <div className="p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <div className="flex flex-wrap items-baseline gap-2.5">
                <span className="text-3xl font-semibold tracking-tight tabular-nums sm:text-4xl">
                  {r.ratioPct === null ? "0%" : `${r.ratioPct}%`}
                </span>
                <span className="text-sm font-medium text-[#333] sm:text-base">cleared without cash</span>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums">
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2.5 bg-[#0a7d3e]" />
                  <span className="font-semibold text-[#0a7d3e]">{r.cleared} mUSD</span>
                  <span className="text-[#555]">cleared</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2.5 bg-[#111]" />
                  <span className="font-semibold text-[#111]">{r.paid} mUSD</span>
                  <span className="text-[#555]">cash</span>
                </span>
                <span className="border border-[#111]/20 bg-[#ededed] px-2 py-0.5 text-[#555]">
                  gross {r.gross} mUSD
                </span>
              </div>
            </div>

            {/* Big proportional bar */}
            <div
              role="img"
              aria-label={`${r.ratioPct ?? 0}% cleared without cash (${r.cleared} mUSD cleared, ${r.paid} mUSD paid in cash out of ${r.gross} mUSD gross)`}
              className="mt-4 flex h-8 w-full overflow-hidden border border-[#111]/40 bg-[#ededed]"
            >
              {pct > 0 && (
                <div
                  style={{ width: `${pct}%` }}
                  className="flex h-full items-center justify-between bg-[#0a7d3e] px-2.5 text-[11px] font-semibold text-white transition-[width] duration-500 motion-reduce:transition-none"
                >
                  <span className="truncate">CLEARED {r.cleared}</span>
                </div>
              )}
              {cashBarPct > 0 && (
                <div
                  style={{ width: `${cashBarPct}%` }}
                  className="flex h-full items-center justify-end bg-[#111] px-2.5 text-[11px] font-semibold text-[#ededed] transition-[width] duration-500 motion-reduce:transition-none"
                >
                  <span className={`truncate ${shortCashDesktop ? "hidden" : shortCashMobile ? "hidden sm:inline" : ""}`}>CASH {r.paid}</span>
                </div>
              )}
            </div>
            {(shortCashMobile || shortCashDesktop) && (
              <div className={`mt-1.5 flex justify-end ${shortCashDesktop ? "" : "sm:hidden"}`}>
                <span className="bg-[#111] px-2 py-0.5 text-[10px] font-semibold text-[#ededed] tabular-nums">CASH {r.paid}</span>
              </div>
            )}

            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#555]">
              <span>
                {r.cycles.length > 1
                  ? `Solver ${r.cycles[0].solver} · ${r.cycles.length} cycles (${r.cycles.map((c) => `${c.size}-node × ${c.amount}`).join(" + ")}) · ${r.edges.length} edges`
                  : cycle
                    ? `Solver ${cycle.solver} · ${cycle.size}-node cycle · ${cycle.amount} mUSD/edge`
                    : "No cycle cleared in this epoch"}
              </span>
              <span>
                Windows {proof.windows.open}s / {proof.windows.clearing}s / {proof.windows.payment}s
              </span>
            </div>
          </div>
        </div>
      ) : (
        <div className="border border-dashed border-[#111]/40 bg-white/50 p-5 text-sm text-[#333]">
          No signed debt recorded yet · circle {proof.circle.slice(0, 6)}…{proof.circle.slice(-4)}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
        {r ? (
          <RingGraph key={r.epoch} proof={activeProof} />
        ) : (
          <div className="grid min-h-[220px] place-items-center border border-dashed border-[#111]/30 bg-white/40 p-6 text-xs text-[#555]">
            Waiting for cleared cycle data.
          </div>
        )}
        <MembersCard proof={activeProof} />
      </div>
    </div>
  );
}
