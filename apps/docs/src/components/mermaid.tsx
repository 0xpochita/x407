"use client";

import { useEffect, useId, useState } from "react";

/** Renders a mermaid chart in the browser with the x407 palette (mono type, ink on paper, green for cleared). */
export function Mermaid({ chart }: { chart: string }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const [svg, setSvg] = useState("");
  const [err, setErr] = useState("");
  const [dark, setDark] = useState(false);

  // The palette depends on the theme: follow the `dark` class on <html> so the lines stay visible after a toggle.
  useEffect(() => {
    const root = document.documentElement;
    const read = () => setDark(root.classList.contains("dark"));
    read();
    const watcher = new MutationObserver(read);
    watcher.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => watcher.disconnect();
  }, []);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const { default: mermaid } = await import("mermaid");
        mermaid.initialize({
          startOnLoad: false,
          suppressErrorRendering: true, // a bad diagram falls back to its source; no error box is left in the page
          securityLevel: "strict",
          theme: "base",
          fontFamily: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace',
          themeVariables: dark
            ? { background: "#0e0e0e", primaryColor: "#1b1b1b", primaryTextColor: "#ededed", primaryBorderColor: "#ededed", lineColor: "#ededed", secondaryColor: "#12301f", tertiaryColor: "#151515", noteBkgColor: "#12301f", noteTextColor: "#ededed" }
            : { background: "#ededed", primaryColor: "#f4f4f4", primaryTextColor: "#111111", primaryBorderColor: "#111111", lineColor: "#111111", secondaryColor: "#dcefe3", tertiaryColor: "#e2e2e2", noteBkgColor: "#dcefe3", noteTextColor: "#111111" },
        });
        const out = await mermaid.render(`m${id}${dark ? "d" : "l"}`, chart.trim());
        if (live) {
          setErr("");
          setSvg(out.svg);
        }
      } catch (e) {
        if (live) setErr(e instanceof Error ? e.message : "diagram failed");
      }
    })();
    return () => {
      live = false;
    };
  }, [chart, id, dark]);

  if (err) return <pre className="x-chip overflow-auto text-xs">{chart}</pre>;
  return <div className="x-dots my-6 flex justify-center overflow-x-auto border border-[var(--color-fd-border)] p-4 [&_svg]:h-auto [&_svg]:max-w-full" role="img" aria-label="diagram" dangerouslySetInnerHTML={{ __html: svg }} />;
}
