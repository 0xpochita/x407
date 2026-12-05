"use client";

import { useEffect, useState } from "react";

const ramp = ["█", "▓", "▒", "═", "─", "─"];
const FPS = 14;
const BLINK_EVERY = 3600;
const BLINK_FOR = 160;
const SCAN_MS = 2600;

type Grid = { cols: number; rows: number; lum: Float32Array; on: Uint8Array };

const char = (lum: number) => ramp[Math.max(0, Math.min(ramp.length - 1, Math.floor(lum * ramp.length)))];

function render(g: Grid, t: number, still: boolean) {
  const blink = !still && t % BLINK_EVERY < BLINK_FOR;
  const scan = ((t % SCAN_MS) / SCAN_MS) * (g.rows + 8) - 4;
  let out = "";
  for (let y = 0; y < g.rows; y++) {
    const d = Math.abs(y - scan);
    const band = still || d > 2.5 ? 0 : 1 - d / 2.5;
    const shift = band > 0.6 && (y + Math.floor(t / 90)) % 3 === 0 ? 1 : 0;
    for (let x = 0; x < g.cols; x++) {
      const sx = Math.min(g.cols - 1, x + shift);
      const i = y * g.cols + sx;
      if (!g.on[i]) {
        out += " ";
        continue;
      }
      const lum = g.lum[i];
      if (blink && lum < 0.33) {
        out += "─";
        continue;
      }
      out += char(lum - band * 0.45);
    }
    out += "\n";
  }
  return out;
}

const grids = new Map<string, Promise<Grid>>();

export function loadGrid(src: string, cols: number) {
  const key = `${src}@${cols}`;
  let p = grids.get(key);
  if (!p) {
    p = new Promise<Grid>((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const rows = Math.round(cols * (img.height / img.width) * 0.55);
        const canvas = document.createElement("canvas");
        canvas.width = cols;
        canvas.height = rows;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return reject(new Error("canvas unavailable"));
        ctx.drawImage(img, 0, 0, cols, rows);
        const { data } = ctx.getImageData(0, 0, cols, rows);
        const g: Grid = { cols, rows, lum: new Float32Array(cols * rows), on: new Uint8Array(cols * rows) };
        for (let i = 0; i < cols * rows; i++) {
          g.on[i] = data[i * 4 + 3] >= 60 ? 1 : 0;
          g.lum[i] = (0.2126 * data[i * 4] + 0.7152 * data[i * 4 + 1] + 0.0722 * data[i * 4 + 2]) / 255;
        }
        resolve(g);
      };
      img.onerror = () => reject(new Error(`failed to load ${src}`));
      img.src = src;
    });
    grids.set(key, p);
  }
  return p;
}

export function AsciiMascot({ src, cols = 72, className = "" }: { src: string; cols?: number; className?: string }) {
  const [art, setArt] = useState("");

  useEffect(() => {
    let live = true;
    let raf = 0;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    loadGrid(src, cols)
      .then((g) => {
        if (!live) return;
        if (still) return setArt(render(g, 0, true));
        let last = 0;
        const tick = (t: number) => {
          if (!live) return;
          if (t - last >= 1000 / FPS) {
            last = t;
            setArt(render(g, t, false));
          }
          raf = requestAnimationFrame(tick);
        };
        setArt(render(g, performance.now(), false));
        raf = requestAnimationFrame(tick);
      })
      .catch(() => {});
    return () => {
      live = false;
      cancelAnimationFrame(raf);
    };
  }, [src, cols]);

  return (
    <pre aria-hidden className={`ascii-float font-code leading-[1] whitespace-pre select-none ${className}`} style={{ minHeight: `${Math.round(cols * 0.55)}em`, minWidth: `${cols * 0.6}em` }}>
      {art}
    </pre>
  );
}
