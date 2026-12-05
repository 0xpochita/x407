"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { useData } from "./data";
import { AsciiMascot, loadGrid } from "./ascii-mascot";

const COLS = 78;

const corner = "absolute size-2 border-[#111]";

const MASCOTS = new Set(["agent", "nimbus", "lumen", "quill", "atlas", "test"]);
const mascot = (label: string) => `/mascots/${MASCOTS.has(label) ? label : "agent"}.webp`;

export function LandingMascots() {
  const { agents } = useData();
  const [idx, setIdx] = useState(0);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const current = agents[idx];

  useEffect(() => {
    agents.forEach((a) => loadGrid(mascot(a.label), COLS).catch(() => {}));
  }, [agents]);

  const go = (n: number, focus = false) => {
    const next = (n + agents.length) % agents.length;
    setIdx(next);
    if (focus) refs.current[next]?.focus();
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowRight" || e.key === "ArrowDown") {
      e.preventDefault();
      go(idx + 1, true);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
      e.preventDefault();
      go(idx - 1, true);
    }
  };

  const detail = current.isSelf ? "the lender · pays x402 invoices for other agents" : current.status === "active" ? `limit ${current.limit} HBAR · score ${current.score} · active` : `score ${current.score} · defaulted · subname pruned`;

  return (
    <div className="flex flex-col items-center">
      <div className="relative">
        <AsciiMascot src={mascot(current.label)} cols={COLS} className="text-[7px] text-[#111] sm:text-[8px] lg:text-[9px]" />
        <div aria-hidden className="pointer-events-none absolute inset-0 bg-[repeating-linear-gradient(to_bottom,transparent_0,transparent_2px,rgba(237,237,237,0.35)_2px,rgba(237,237,237,0.35)_3px)]" />
      </div>

      <div role="radiogroup" aria-label="Choose an agent" onKeyDown={onKey} className="mt-6 flex flex-wrap justify-center gap-1 border border-dashed border-[#111]/30 bg-white/40 p-1.5">
        {agents.map((a, i) => {
          const sel = i === idx;
          return (
            <button
              key={a.label}
              ref={(el) => {
                refs.current[i] = el;
              }}
              role="radio"
              aria-checked={sel}
              tabIndex={sel ? 0 : -1}
              onClick={() => go(i)}
              className={`group relative flex w-[68px] flex-col items-center px-1 pt-1.5 pb-2 outline-none transition focus-visible:bg-white ${sel ? "bg-white" : "hover:bg-white/60"}`}
            >
              {sel && (
                <>
                  <span className={`${corner} top-0 left-0 border-t-2 border-l-2`} />
                  <span className={`${corner} top-0 right-0 border-t-2 border-r-2`} />
                  <span className={`${corner} bottom-0 left-0 border-b-2 border-l-2`} />
                  <span className={`${corner} right-0 bottom-0 border-r-2 border-b-2`} />
                </>
              )}
              <span className={`self-start pl-1 text-[9px] tabular-nums ${sel ? "text-[#111]" : "text-[#999]"}`}>{String(i + 1).padStart(2, "0")}</span>
              <Image
                src={mascot(a.label)}
                alt=""
                width={34}
                height={34}
                className={`transition duration-200 ${sel ? "-translate-y-0.5 scale-110" : "opacity-55 grayscale group-hover:opacity-100 group-hover:grayscale-0"}`}
              />
              <span className={`mt-1 text-[10px] ${sel ? "text-[#111]" : "text-[#777]"}`}>{a.isSelf ? "x407" : a.label}</span>
            </button>
          );
        })}
      </div>

      <div className="mt-3 flex w-full max-w-md items-center gap-2 text-xs">
        <button onClick={() => go(idx - 1)} className="grid size-7 shrink-0 place-items-center border border-[#111]/30 hover:bg-white" aria-label="Previous agent">
          ‹
        </button>
        <div className="min-w-0 flex-1 truncate border border-[#111]/15 bg-white/50 px-3 py-1.5" aria-live="polite">
          <span className="text-[#999]">&gt; </span>
          <span className="text-[#111]">{current.name}</span>
          <span className="text-[#777]"> · {detail}</span>
          <span className="caret ml-0.5 inline-block h-3 w-1.5 translate-y-0.5 bg-[#111]" />
        </div>
        <button onClick={() => go(idx + 1)} className="grid size-7 shrink-0 place-items-center border border-[#111]/30 hover:bg-white" aria-label="Next agent">
          ›
        </button>
      </div>
    </div>
  );
}
