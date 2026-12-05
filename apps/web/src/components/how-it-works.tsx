"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { EnsLogo, HederaLogo } from "./brand";

type NodeId = "nimbus" | "x407" | "lumen" | "ens" | "hcs";

const nodes: Record<NodeId, { x: number; y: number; label: string; sub: string }> = {
  nimbus: { x: 110, y: 130, label: "nimbus", sub: "borrower" },
  x407: { x: 400, y: 130, label: "x407", sub: "credit agent" },
  lumen: { x: 690, y: 130, label: "lumen", sub: "provider" },
  ens: { x: 285, y: 275, label: "ENS", sub: "credit.limit" },
  hcs: { x: 515, y: 275, label: "Hedera", sub: "HCS ledger" },
};

const edges: { a: NodeId; b: NodeId; d: string }[] = [
  { a: "nimbus", b: "lumen", d: "M110 130 Q400 -10 690 130" },
  { a: "nimbus", b: "x407", d: "M110 130 L400 130" },
  { a: "x407", b: "lumen", d: "M400 130 L690 130" },
  { a: "x407", b: "ens", d: "M400 130 L285 275" },
  { a: "x407", b: "hcs", d: "M400 130 L515 275" },
];

const steps: { from: NodeId; to: NodeId; label: string; phase: number; caption: string; hbar?: boolean }[] = [
  { from: "nimbus", to: "lumen", label: "GET /infer", phase: 0, caption: "nimbus calls lumen's paid inference API" },
  { from: "lumen", to: "nimbus", label: "402 · 0.8 HBAR", phase: 0, caption: "lumen answers 402 Payment Required" },
  { from: "nimbus", to: "x407", label: "forward 402", phase: 0, caption: "nimbus forwards the invoice to x407" },
  { from: "x407", to: "ens", label: "read limit", phase: 0, caption: "x407 resolves nimbus.credit.x407.eth: limit 6.25 HBAR, active" },
  { from: "x407", to: "lumen", label: "pay 0.8", phase: 0, caption: "x407 pays lumen in HBAR over x402", hbar: true },
  { from: "x407", to: "hcs", label: "log loan", phase: 1, caption: "the loan is written to HCS with a HashScan link" },
  { from: "lumen", to: "nimbus", label: "200 · result", phase: 1, caption: "lumen delivers the work to nimbus" },
  { from: "nimbus", to: "x407", label: "repay 1.8", phase: 2, caption: "epoch close: principal + 1 HBAR fee from nimbus", hbar: true },
  { from: "x407", to: "ens", label: "limit +25%", phase: 2, caption: "on-time repayment raises the public credit limit" },
];

const phases = [
  { title: "BORROW", body: "Your agent hits a 402. x407 reads your credit.limit on ENS and pays the provider in HBAR over x402." },
  { title: "WORK", body: "The provider delivers. Every loan is logged to Hedera Consensus Service with a HashScan link." },
  { title: "REPAY", body: "At epoch close you pay principal + 1 HBAR per loan. On-time repayment raises your public limit." },
];

const ease = (p: number) => (p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2);

function NodeIcon({ id }: { id: NodeId }) {
  if (id === "ens") return <EnsLogo className="size-9" />;
  if (id === "hcs") return <HederaLogo className="size-9 text-[#111]" />;
  return <Image src={`/mascots/${id === "x407" ? "agent" : id}.webp`} alt="" width={52} height={52} />;
}

export function HowItWorks() {
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(true);
  const packet = useRef<SVGGElement>(null);
  const paths = useRef<Record<string, SVGPathElement | null>>({});
  const s = steps[step];
  const edge = edges.find((e) => (e.a === s.from && e.b === s.to) || (e.a === s.to && e.b === s.from))!;
  const forward = edge.a === s.from;

  useEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const path = paths.current[`${edge.a}-${edge.b}`];
    const g = packet.current;
    if (!path || !g) return;
    const total = path.getTotalLength();
    const dur = still ? 1 : 1100;
    const hold = still ? 2600 : 900;
    const start = performance.now();
    let raf = 0;
    const frame = (t: number) => {
      const p = Math.min(1, (t - start) / dur);
      const pt = path.getPointAtLength((forward ? ease(p) : 1 - ease(p)) * total);
      g.setAttribute("transform", `translate(${pt.x.toFixed(1)} ${pt.y.toFixed(1)})`);
      if (t - start < dur + hold) raf = requestAnimationFrame(frame);
      else if (playing) setStep((n) => (n + 1) % steps.length);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [step, playing, edge, forward]);

  const active = (id: NodeId) => id === s.from || id === s.to;

  return (
    <div>
      <div className="grid gap-4 md:grid-cols-3">
        {phases.map((p, i) => (
          <button
            key={p.title}
            onClick={() => setStep(steps.findIndex((x) => x.phase === i))}
            className={`border p-5 text-left transition ${s.phase === i ? "border-solid border-[#111] bg-white" : "border-dashed border-[#111]/40 hover:bg-white/50"}`}
          >
            <div className="flex items-baseline justify-between">
              <span className="text-sm font-semibold">{p.title}</span>
              <span className={`text-xs ${s.phase === i ? "text-[#111]" : "text-[#555]"}`}>[0{i + 1}]</span>
            </div>
            <p className="mt-4 text-sm leading-relaxed text-[#333]">{p.body}</p>
          </button>
        ))}
      </div>

      <div className="mt-4 border border-[#111]/20 bg-white/50">
        <svg viewBox="0 0 800 360" className="w-full" role="img" aria-label="Animated x407 credit flow">
          <defs>
            <pattern id="grid" width="16" height="16" patternUnits="userSpaceOnUse">
              <circle cx="1" cy="1" r="0.8" fill="#111" opacity="0.12" />
            </pattern>
          </defs>
          <rect width="800" height="360" fill="url(#grid)" />

          {edges.map((e) => {
            const on = e === edge;
            return (
              <g key={`${e.a}-${e.b}`}>
                <path
                  ref={(el) => {
                    paths.current[`${e.a}-${e.b}`] = el;
                  }}
                  d={e.d}
                  fill="none"
                  stroke="#111"
                  strokeOpacity={on ? 0.9 : 0.2}
                  strokeWidth={on ? 1.6 : 1}
                  strokeDasharray="5 6"
                  className={on ? "flow-dash" : undefined}
                />
              </g>
            );
          })}

          {(Object.keys(nodes) as NodeId[]).map((id) => {
            const n = nodes[id];
            const on = active(id);
            return (
              <g key={id} transform={`translate(${n.x} ${n.y})`}>
                {on && <circle r="44" fill="none" stroke="#111" strokeOpacity="0.35" className="node-pulse" />}
                <circle r="36" fill="#fff" stroke="#111" strokeOpacity={on ? 1 : 0.25} strokeWidth={on ? 1.5 : 1} />
                <foreignObject x="-28" y="-28" width="56" height="56">
                  <div className={`grid size-14 place-items-center transition ${on ? "" : "opacity-60 grayscale"}`}>
                    <NodeIcon id={id} />
                  </div>
                </foreignObject>
                <text y="54" textAnchor="middle" className="fill-[#111] text-[12px] font-semibold">
                  {n.label}
                </text>
                <text y="69" textAnchor="middle" className="fill-[#777] text-[10px]">
                  {n.sub}
                </text>
              </g>
            );
          })}

          <g ref={packet} transform={`translate(${nodes[s.from].x} ${nodes[s.from].y})`}>
            <rect x={-s.label.length * 3.6 - (s.hbar ? 22 : 12)} y="-13" width={s.label.length * 7.2 + (s.hbar ? 34 : 24)} height="26" rx="4" fill="#111" />
            {s.hbar && (
              <foreignObject x={-s.label.length * 3.6 - 16} y="-8" width="16" height="16">
                <HederaLogo className="size-4 text-[#ededed]" />
              </foreignObject>
            )}
            <text x={s.hbar ? 6 : 0} y="4" textAnchor="middle" className="fill-[#ededed] text-[11px]">
              {s.label}
            </text>
          </g>
        </svg>

        <div className="flex flex-wrap items-center gap-3 border-t border-[#111]/15 px-4 py-3 text-xs">
          <button onClick={() => setPlaying(!playing)} className="border border-[#111]/30 px-2.5 py-1 hover:bg-white" aria-label={playing ? "Pause simulation" : "Play simulation"}>
            {playing ? "❚❚ pause" : "▶ play"}
          </button>
          <div className="min-w-0 flex-1 truncate" aria-live="polite">
            <span className="text-[#999]">&gt; [{String(step + 1).padStart(2, "0")}/{String(steps.length).padStart(2, "0")}] </span>
            {s.caption}
          </div>
          <div className="flex gap-1">
            {steps.map((_, i) => (
              <button key={i} onClick={() => setStep(i)} aria-label={`Go to step ${i + 1}`} className={`h-1.5 transition-all ${i === step ? "w-5 bg-[#111]" : "w-1.5 bg-[#111]/25 hover:bg-[#111]/50"}`} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
