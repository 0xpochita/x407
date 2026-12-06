"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { EnsLogo, HederaLogo } from "./brand";

// An animated walk through one epoch of the barter circle: five agents, one closed loop of debt.
// The amounts are an example (mUSD); the limit share is read live from the circle's parameters.

const W = 640;
const H = 490;
const CX = 320;
const CY = 250;
const R = 34;
const STEP_MS = 6200;
const STAKE = 100;

const agents = [
  { id: "nimbus", img: "nimbus", side: "up" },
  { id: "lumen", img: "lumen", side: "right" },
  { id: "atlas", img: "atlas", side: "down" },
  { id: "quill", img: "quill", side: "down" },
  { id: "pixel", img: "agent", side: "left" },
] as const;

const pos = agents.map((_, i) => {
  const a = ((-90 + i * 72) * Math.PI) / 180;
  return { x: CX + 200 * Math.cos(a), y: CY + 140 * Math.sin(a) };
});

// Debt runs round the ring: agent i owes agent i+1. The loop is closed, so the smallest edge (7) clears all around.
const owed = [12, 9, 12, 7, 10];
const CLEAR = Math.min(...owed);
const left = owed.map((o) => o - CLEAR);
const UNPAID = 2; // the edge from atlas to quill is never paid in cash
const gross = owed.reduce((a, b) => a + b, 0);
const cash = left.reduce((a, b, i) => a + (i === UNPAID ? 0 : b), 0);

const edges = owed.map((_, i) => {
  const a = pos[i];
  const b = pos[(i + 1) % agents.length];
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const ux = (b.x - a.x) / len;
  const uy = (b.y - a.y) / len;
  const p0 = { x: a.x + ux * (R + 6), y: a.y + uy * (R + 6) };
  const p1 = { x: b.x - ux * (R + 8), y: b.y - uy * (R + 8) };
  return { p0, p1, ux, uy, len: Math.hypot(p1.x - p0.x, p1.y - p0.y), mid: { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 } };
});

const tabs = ["JOIN", "SIGN", "CLEAR", "SETTLE", "PROVE"];

const clamp = (n: number) => Math.max(0, Math.min(1, n));
const ramp = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
const ease = (p: number) => (p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2);
const lerp = (a: number, b: number, p: number) => a + (b - a) * p;
const num = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

function caption(step: number, t: number) {
  if (step === 0) return "Stake tokens. Your stake sets your limit.";
  if (step === 1) return "Sign IOUs: vouchers in mUSD.";
  if (step === 2) return "A closed loop. Same amount off every edge.";
  if (step === 3) return t > 2100 ? "Unpaid edge: stake pays, debtor suspended." : "Only the remainder is paid in cash.";
  return "Logged on HCS. Limits published on ENS.";
}

function Chip({ x, y, text, tone = "ink", o = 1, k = 1 }: { x: number; y: number; text: string; tone?: "ink" | "bad"; o?: number; k?: number }) {
  const w = (text.length * 8 + 16) * k;
  const c = tone === "bad" ? "#c8102e" : "#111";
  return (
    <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`} opacity={o}>
      <rect x={-w / 2} y={-12 * k} width={w} height={24 * k} rx="3" fill="#fff" stroke={c} strokeWidth="1.2" />
      <text y={5 * k} textAnchor="middle" fill={c} className="font-semibold" style={{ fontSize: 14 * k }}>
        {text}
      </text>
    </g>
  );
}

function Pill({ x, y, anchor, text, tone = "ink", o = 1, k = 1 }: { x: number; y: number; anchor: "start" | "middle" | "end"; text: string; tone?: "ink" | "bad"; o?: number; k?: number }) {
  const w = (text.length * 7.4 + 14) * k;
  const x0 = anchor === "start" ? 0 : anchor === "end" ? -w : -w / 2;
  const c = tone === "bad" ? "#c8102e" : "#111";
  return (
    <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`} opacity={o}>
      <rect x={x0} y={-11 * k} width={w} height={22 * k} rx="3" fill={tone === "bad" ? "#c8102e" : "#fff"} stroke={c} strokeWidth="1.1" />
      <text x={x0 + w / 2} y={5 * k} textAnchor="middle" fill={tone === "bad" ? "#fff" : c} style={{ fontSize: 13 * k }}>
        {text}
      </text>
    </g>
  );
}

function Coin({ x, y, o = 1, ring }: { x: number; y: number; o?: number; ring?: boolean }) {
  return (
    <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`} opacity={o}>
      <circle r="9" fill={ring ? "#fff" : "#111"} stroke="#111" strokeWidth={ring ? 2 : 0} />
      <text y="4" textAnchor="middle" fill={ring ? "#111" : "#ededed"} className="text-[11px] font-semibold">
        $
      </text>
    </g>
  );
}

function arrow(e: (typeof edges)[number], color: string, o: number) {
  const { x, y } = e.p1;
  const px = -e.uy;
  const py = e.ux;
  const pts = [`${x},${y}`, `${x - e.ux * 12 + px * 6},${y - e.uy * 12 + py * 6}`, `${x - e.ux * 12 - px * 6},${y - e.uy * 12 - py * 6}`].join(" ");
  return <polygon points={pts} fill={color} opacity={o} />;
}

export function LandingHow({ limitPct }: { limitPct?: number | null }) {
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [t, setT] = useState(0);
  const tRef = useRef(0);
  const playRef = useRef(true);
  const still = useRef(false);
  const [narrow, setNarrow] = useState(false);
  const k = narrow ? 1.3 : 1;
  const limit = num(STAKE * ((limitPct ?? 25) / 100));

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 639px)");
    const onMq = () => setNarrow(mq.matches);
    onMq();
    mq.addEventListener("change", onMq);
    still.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (still.current) {
      tRef.current = STEP_MS - 400;
      setT(STEP_MS - 400);
    }
    return () => mq.removeEventListener("change", onMq);
  }, []);

  useEffect(() => {
    playRef.current = playing;
  }, [playing]);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let timer = 0;
    let last = performance.now();
    const frame = (now: number) => {
      const dt = now - last;
      last = now;
      if (still.current) {
        // reduced motion: show each step finished, then move on after a pause
        tRef.current = STEP_MS - 400;
        setT(tRef.current);
        timer = window.setTimeout(() => {
          if (playRef.current) setStep((n) => (n + 1) % tabs.length);
        }, 3600);
        return;
      }
      tRef.current += dt;
      if (tRef.current >= STEP_MS) {
        tRef.current = 0;
        setStep((n) => (n + 1) % tabs.length);
      }
      setT(tRef.current);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [playing, step]);

  const go = (i: number) => {
    tRef.current = playing && !still.current ? 0 : STEP_MS - 400;
    setStep(i);
    setT(tRef.current);
  };

  // ---- per-step drawing -------------------------------------------------------------------------------------------------
  const suspended = (step === 3 && t > 3300) || step === 4;
  const edgeProgress = (i: number) => (step === 0 ? 0 : step === 1 ? ease(ramp(t, i * 520, i * 520 + 640)) : 1);

  return (
    <div>
      <div className="grid grid-cols-5 gap-2 sm:gap-3">
        {tabs.map((name, i) => (
          <button
            key={name}
            onClick={() => go(i)}
            className={`relative overflow-hidden border px-1 py-3 text-center transition sm:px-4 sm:py-4 sm:text-left ${step === i ? "border-solid border-[#111] bg-white" : "border-dashed border-[#111]/40 hover:bg-white/50"}`}
          >
            <span className="flex items-baseline justify-center gap-2 sm:justify-between">
              <span className="text-[11px] font-semibold sm:text-sm">{name}</span>
              <span className={`hidden text-xs sm:inline ${step === i ? "text-[#111]" : "text-[#555]"}`}>[0{i + 1}]</span>
            </span>
            {step === i && <span className="absolute bottom-0 left-0 h-[2px] bg-[#111]" style={{ width: `${(t / STEP_MS) * 100}%` }} />}
          </button>
        ))}
      </div>

      <div className="mt-4 border border-[#111]/20 bg-white/50">
        <svg viewBox={narrow ? `40 0 ${W - 80} ${H}` : `0 0 ${W} ${H}`} className="mx-auto block w-full max-w-[820px]" role="img" aria-label="Animated diagram of one epoch in the barter circle">
          <defs>
            <pattern id="how-grid" width="16" height="16" patternUnits="userSpaceOnUse">
              <circle cx="1" cy="1" r="0.8" fill="#111" opacity="0.12" />
            </pattern>
          </defs>
          <rect x="0" width={W} height={H} fill="url(#how-grid)" />

          {/* the ring */}
          <ellipse cx={CX} cy={CY} rx="200" ry="140" fill="none" stroke="#111" strokeOpacity="0.1" strokeDasharray="3 7" />

          {/* the stake pool in the middle (JOIN, CLEAR, SETTLE) */}
          {step !== 4 && (
            <g transform={`translate(${CX} ${CY})`} opacity={step === 1 ? 0.45 : 1}>
              <circle r={(step === 0 ? 46 : 52) + (k - 1) * 30} fill="#fff" stroke="#111" strokeDasharray="4 5" strokeOpacity="0.7" />
              {step === 0 && (
                <text y={-60 - (k - 1) * 30} textAnchor="middle" className="fill-[#555]" style={{ fontSize: 12 * k }}>
                  STAKE POOL
                </text>
              )}
            </g>
          )}

          {/* debt edges */}
          {edges.map((e, i) => {
            const p = edgeProgress(i);
            if (p <= 0) return null;
            const faded = step === 3 && left[i] === 0;
            const bad = step === 3 && i === UNPAID && t > 1500;
            const lit = step === 2 || (step === 3 && !faded && !bad);
            const color = bad ? "#c8102e" : "#111";
            const o = step === 4 ? 0.18 : faded ? 0.15 : 1;
            return (
              <g key={i} opacity={o}>
                <line
                  x1={e.p0.x}
                  y1={e.p0.y}
                  x2={e.p1.x}
                  y2={e.p1.y}
                  stroke={color}
                  strokeWidth={lit ? 2 : 1.4}
                  strokeDasharray={lit || bad ? "5 6" : `${e.len} ${e.len}`}
                  strokeDashoffset={lit || bad ? undefined : e.len * (1 - p)}
                  className={lit || bad ? "flow-dash" : undefined}
                />
                {p > 0.95 && arrow(e, color, 1)}
              </g>
            );
          })}

          {/* JOIN: coins fall into the pool */}
          {step === 0 &&
            agents.map((_, i) => {
              const s = i * 360;
              const p = ease(ramp(t, s, s + 1150));
              if (t < s) return null;
              const settled = p >= 1;
              const a = (i / agents.length) * Math.PI * 2;
              const x = settled ? CX + Math.cos(a) * 22 : lerp(pos[i].x, CX + Math.cos(a) * 22, p);
              const y = settled ? CY + Math.sin(a) * 22 : lerp(pos[i].y, CY + Math.sin(a) * 22, p);
              return <Coin key={i} x={x} y={y} />;
            })}

          {/* SIGN: the voucher travels along its edge as a black pill */}
          {step === 1 &&
            edges.map((e, i) => {
              const p = edgeProgress(i);
              if (p <= 0 || p >= 1) return null;
              const text = `${owed[i]} mUSD`;
              const w = (text.length * 7.4 + 18) * k;
              return (
                <g key={`v${i}`} transform={`translate(${lerp(e.p0.x, e.p1.x, p).toFixed(1)} ${lerp(e.p0.y, e.p1.y, p).toFixed(1)})`}>
                  <rect x={-w / 2} y={-12 * k} width={w} height={24 * k} rx="4" fill="#111" />
                  <text y={4.5 * k} textAnchor="middle" fill="#ededed" style={{ fontSize: 12 * k }}>
                    {text}
                  </text>
                </g>
              );
            })}

          {/* CLEAR: the same amount leaves the pool */}
          {step === 2 && (
            <g transform={`translate(${CX} ${CY})`} opacity={ease(ramp(t, 600, 1100))}>
              <text y="-4" textAnchor="middle" className="fill-[#111] font-semibold" style={{ fontSize: 26 * k }}>
                −{CLEAR}
              </text>
              <text y={16 * k} textAnchor="middle" className="fill-[#555]" style={{ fontSize: 12 * k }}>
                every edge
              </text>
            </g>
          )}

          {/* SETTLE: cash dots on the paid edges; the unpaid edge draws from stake */}
          {step === 3 && (
            <>
              <g transform={`translate(${CX} ${CY})`} opacity={ease(ramp(t, 200, 700))}>
                <text y={-6 * k} textAnchor="middle" className="fill-[#555]" style={{ fontSize: 12 * k }}>
                  {gross} owed
                </text>
                <text y={18 * k} textAnchor="middle" className="fill-[#111] font-semibold" style={{ fontSize: 19 * k }}>
                  {cash} cash
                </text>
              </g>
              {edges.map((e, i) => {
                if (left[i] === 0 || i === UNPAID) return null;
                return [0, 1].map((k) => {
                  const p = ((t - 500 - k * 650 - i * 150) % 1500) / 1500;
                  if (t < 500 + k * 650 + i * 150) return null;
                  return <Coin key={`${i}-${k}`} x={lerp(e.p0.x, e.p1.x, p)} y={lerp(e.p0.y, e.p1.y, p)} o={Math.sin(Math.PI * p) ** 0.5} />;
                });
              })}
              {t > 2100 && t < 3400 &&
                [0, 1].map((k) => {
                  const e = edges[UNPAID];
                  const p = clamp((t - 2100 - k * 300) / 900);
                  const from = pos[UNPAID];
                  return <Coin key={`s${k}`} x={lerp(from.x, e.p1.x, ease(p))} y={lerp(from.y, e.p1.y, ease(p))} ring o={p > 0 ? 1 : 0} />;
                })}
            </>
          )}

          {/* SIGN / CLEAR / SETTLE: amount chips on each edge */}
          {step >= 1 && step <= 3 &&
            edges.map((e, i) => {
              if (edgeProgress(i) < (step === 1 ? 1 : 0.6)) return null;
              let text = `${owed[i]} mUSD`;
              if (step === 2) text = t < 1300 ? `${owed[i]}` : `${owed[i]} − ${CLEAR} = ${left[i]}`;
              if (step === 3) text = left[i] === 0 ? "0" : `${left[i]}`;
              const bad = step === 3 && i === UNPAID && t > 1500;
              if (step === 3 && bad) text = `✕ ${left[i]}`;
              return <Chip key={i} k={k} x={e.mid.x} y={e.mid.y} text={text} tone={bad ? "bad" : "ink"} o={step === 3 && left[i] === 0 ? 0.35 : 1} />;
            })}

          {/* PROVE: the HCS log and the ENS badge */}
          {step === 4 && (
            <g>
              {[
                { y: 168, logo: <HederaLogo className="size-8 text-[#111]" />, label: "HCS log", at: 0 },
                { y: 258, logo: <EnsLogo className="size-8" />, label: "ENS limits", at: 900 },
              ].map((c) => {
                const o = ease(ramp(t, c.at, c.at + 500));
                const rows = [0.82, 0.6, 0.72];
                return (
                  <g key={c.label} transform={`translate(${CX - 92} ${c.y + (1 - o) * 12})`} opacity={o}>
                    <rect width="184" height="72" fill="#fff" stroke="#111" />
                    <foreignObject x="10" y="8" width="32" height="32">
                      <div className="grid size-8 place-items-center">{c.logo}</div>
                    </foreignObject>
                    <text x="50" y="30" className="fill-[#111] text-[14px] font-semibold">
                      {c.label}
                    </text>
                    {rows.map((w, r) => (
                      <rect key={r} x="10" y={46 + r * 7} width={164 * w * ease(ramp(t, c.at + 400 + r * 250, c.at + 900 + r * 250))} height="3" fill="#111" opacity="0.55" />
                    ))}
                    <g transform="translate(166 18)" opacity={ramp(t, c.at + 1300, c.at + 1500)}>
                      <circle r="9" fill="#0a7d3e" />
                      <text y="4" textAnchor="middle" fill="#fff" className="text-[12px] font-semibold">
                        ✓
                      </text>
                    </g>
                  </g>
                );
              })}
            </g>
          )}

          {/* agents */}
          {agents.map((a, i) => {
            const { x, y } = pos[i];
            const on = step === 4 ? true : step === 0 ? t > i * 360 + 800 : true;
            const sus = suspended && i === UNPAID;
            const stroke = sus ? "#c8102e" : "#111";
            const side = narrow && (a.side === "left" || a.side === "right") ? "up" : a.side;
            const nameX = side === "right" ? x + R + 16 : side === "left" ? x - R - 16 : x;
            const nameY = side === "up" ? y - R - 12 : side === "down" ? y + R + 22 * k : y - 2;
            const anchor = side === "right" ? "start" : side === "left" ? "end" : "middle";
            const pillY = side === "up" ? nameY - 22 * k - 8 : side === "down" ? nameY + 22 * k : y + 22;
            const pulse = step === 2 || (step === 3 && !sus);
            // the pill under (or beside) the name tells the state for the step
            let pill: { text: string; tone?: "ink" | "bad"; o: number } | null = null;
            if (step === 0) pill = { text: `limit ${limit}`, o: ease(ramp(t, i * 360 + 1250, i * 360 + 1700)) };
            if (step === 3 && sus) pill = { text: "suspended", tone: "bad", o: ease(ramp(t, 3300, 3700)) };
            if (step === 4 && sus) pill = { text: "suspended", tone: "bad", o: 1 };
            if (step === 4 && !sus) pill = { text: "active", o: ease(ramp(t, 1800 + i * 120, 2200 + i * 120)) };
            return (
              <g key={a.id}>
                <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}>
                  {pulse && <circle r={R + 8} fill="none" stroke="#111" strokeOpacity="0.35" className="node-pulse" />}
                  <circle r={R} fill="#fff" stroke={stroke} strokeWidth={sus ? 2 : 1.4} strokeOpacity={on ? 1 : 0.3} />
                  <foreignObject x="-24" y="-24" width="48" height="48">
                    <div className={`grid size-12 place-items-center transition ${sus ? "opacity-60 grayscale" : on ? "" : "opacity-50 grayscale"}`}>
                      <Image src={`/mascots/${a.img}.webp`} alt="" width={44} height={44} />
                    </div>
                  </foreignObject>
                </g>
                <text x={nameX} y={nameY} textAnchor={anchor} className="fill-[#111] font-semibold" style={{ fontSize: 14 * k }}>
                  {a.id}
                </text>
                {pill && (
                  <Pill k={k} x={nameX} y={pillY} anchor={anchor} text={pill.text} tone={pill.tone} o={pill.o} />
                )}
              </g>
            );
          })}
        </svg>

        <div className="flex flex-wrap items-center gap-3 border-t border-[#111]/15 px-4 py-3 text-xs">
          <button
            onClick={() => {
              const next = !playing;
              if (next && tRef.current >= STEP_MS - 400) tRef.current = 0;
              setPlaying(next);
            }}
            className="border border-[#111]/30 px-2.5 py-1 hover:bg-white"
            aria-label={playing ? "Pause animation" : "Play animation"}
          >
            {playing ? "❚❚ pause" : "▶ play"}
          </button>
          <div className="min-w-0 flex-1 basis-40" aria-live="polite">
            <span className="text-[#999]">&gt; [0{step + 1}/05] </span>
            {caption(step, t)}
          </div>
          <div className="flex gap-1">
            {tabs.map((_, i) => (
              <button key={i} onClick={() => go(i)} aria-label={`Go to step ${i + 1}`} className={`h-1.5 transition-all ${i === step ? "w-5 bg-[#111]" : "w-1.5 bg-[#111]/25 hover:bg-[#111]/50"}`} />
            ))}
          </div>
        </div>
        <p className="border-t border-[#111]/10 px-4 py-2 text-[11px] text-[#777]">Example amounts in mUSD on testnet. The limit share comes from the live circle.</p>
      </div>
    </div>
  );
}
