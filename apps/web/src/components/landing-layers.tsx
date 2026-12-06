"use client";

import { useEffect, useState } from "react";
import { EnsLogo, HederaLogo } from "./brand";
import { Icon, type IconName } from "./icons";
import { PixelText } from "./pixel-text";

const steps = [
  { name: "AGENTS", token: "MCP", caption: "Agents discover and use tools." },
  { name: "PAYWALL", token: "402", caption: "Choose credit or exact payment." },
  { name: "CIRCLE", token: "CLEAR", caption: "Vouchers clear in cycles." },
  { name: "ASSETS", token: "SETTLE", caption: "Assets and credit settle." },
  { name: "PROOF", token: "PROVE", caption: "Testnet and sandbox records." },
];

type Node = { x: number; y: number; label: string; sub: string; stage: number; icon?: IconName; logo?: "hedera" | "ens"; mascot?: boolean };
const nodes: Node[] = [
  { x: 200, y: 54, label: "Agents & MCP", sub: "discover · act", stage: 0, mascot: true },
  { x: 200, y: 157, label: "x402 paywall", sub: "credit · exact", stage: 1, icon: "bolt" },
  { x: 105, y: 265, label: "Barter circle", sub: "stake · voucher", stage: 2, icon: "swap" },
  { x: 295, y: 265, label: "Open clearing", sub: "verify · net", stage: 2, icon: "network" },
  { x: 105, y: 373, label: "Asset escrow", sub: "lock · release", stage: 3, icon: "grid" },
  { x: 295, y: 373, label: "Credit layer", sub: "review · lend", stage: 3, icon: "ledger" },
  { x: 65, y: 486, label: "Hedera", sub: "EVM · HCS", stage: 4, logo: "hedera" },
  { x: 200, y: 486, label: "ENS", sub: "Sepolia", stage: 4, logo: "ens" },
  { x: 335, y: 486, label: "Sandscale", sub: "not a TEE", stage: 4, icon: "grid" },
];

const links = [
  { d: "M200 110 V133", stage: 1 },
  { d: "M200 213 V225 H105 V241 M200 225 H295 V241", stage: 2 },
  { d: "M105 321 V349 M295 321 V349", stage: 3 },
  { d: "M105 429 V440 H65 V462 M105 440 H200 V462 M295 429 V440 H200 M295 440 H335 V462", stage: 4 },
];
const tokenPositions = [[200, 120], [200, 120], [200, 225], [105, 335], [200, 440]];

export function LandingLayers() {
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    if (!playing || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => setStep((current) => (current + 1) % steps.length), 2600);
    return () => window.clearInterval(timer);
  }, [playing]);

  return (
    <section id="layers" className="mx-auto max-w-6xl scroll-mt-6 px-6 py-16">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 className="text-xs tracking-[0.3em] text-[#555]">LAYERS</h2>
          <p className="mt-3 text-xl font-semibold tracking-tight sm:text-2xl">One connected stack.</p>
        </div>
        <PixelText text="X407" className="w-16 text-[#111] sm:w-20" />
      </div>

      <div className="mt-6 overflow-hidden border border-[#111]/20 bg-white/50" style={{ backgroundImage: "radial-gradient(#1112 1px, transparent 1px)", backgroundSize: "16px 16px" }}>
        <svg viewBox="0 0 400 560" className="mx-auto block w-full max-w-[500px]" role="img" aria-label="x407 architecture: agents, paywall, barter, assets and testnet infrastructure">
          {links.map((link) => (
            <path key={link.d} d={link.d} fill="none" stroke="#111" strokeWidth={step === link.stage ? 1.5 : 1} strokeOpacity={step === link.stage ? .85 : .2} strokeDasharray="4 5" className={step === link.stage ? "flow-dash" : undefined} />
          ))}
          {nodes.map((node) => {
            const active = node.stage === step;
            return (
              <g key={node.label} role="button" tabIndex={0} aria-label={`${node.label}: ${node.sub}`} onClick={() => setStep(node.stage)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setStep(node.stage); } }} className="cursor-pointer focus:outline-none">
                <circle cx={node.x} cy={node.y} r="24" fill="#fff" stroke="#111" strokeOpacity={active ? 1 : .35} strokeWidth={active ? 1.5 : 1} strokeDasharray={active ? undefined : "3 3"} />
                {node.mascot && <image href="/mascots/agent.webp" x={node.x - 20} y={node.y - 20} width="40" height="40" />}
                {node.icon && <svg x={node.x - 11} y={node.y - 11} width="22" height="22" viewBox="0 0 24 24"><Icon name={node.icon} className="size-full" /></svg>}
                {node.logo === "hedera" && <svg x={node.x - 11} y={node.y - 11} width="22" height="22" viewBox="0 0 24 24"><HederaLogo className="size-full text-[#111]" /></svg>}
                {node.logo === "ens" && <svg x={node.x - 11} y={node.y - 11} width="22" height="22" viewBox="0 0 24 24"><EnsLogo className="size-full grayscale" /></svg>}
                <text x={node.x} y={node.y + 38} textAnchor="middle" fill="#111" fontSize="11" fontWeight="600">{node.label}</text>
                <text x={node.x} y={node.y + 52} textAnchor="middle" fill="#666" fontSize="9">{node.sub}</text>
              </g>
            );
          })}
          <g className="transition-transform duration-700 motion-reduce:transition-none" style={{ transform: `translate(${tokenPositions[step][0]}px, ${tokenPositions[step][1]}px)` }} aria-hidden="true">
            <rect x="-25" y="-9" width="50" height="18" rx="9" fill="#111" />
            <text textAnchor="middle" y="3" fill="#fff" fontSize="8" fontWeight="600">{steps[step].token}</text>
          </g>
        </svg>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-[#111]/20 px-4 py-3 text-xs">
          <button type="button" onClick={() => setPlaying((value) => !value)} className="order-1 shrink-0 border border-[#111]/40 px-2 py-1 hover:bg-white" aria-label={playing ? "Pause layer animation" : "Play layer animation"}>
            {playing ? "❚❚ pause" : "▶ play"}
          </button>
          <p className="order-3 min-w-0 basis-full text-[#444] sm:order-2 sm:flex-1 sm:basis-auto" aria-live="polite">&gt; [{String(step + 1).padStart(2, "0")}/05] {steps[step].caption}</p>
          <div className="order-2 ml-auto flex gap-1.5 sm:order-3 sm:ml-0" aria-label="Architecture steps">
            {steps.map((item, index) => (
              <button key={item.name} type="button" onClick={() => setStep(index)} aria-label={`Show ${item.name.toLowerCase()}`} aria-pressed={step === index} className={`size-3 border border-[#111] ${step === index ? "bg-[#111]" : "bg-transparent"}`} />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
