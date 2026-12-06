"use client";

import { usePathname } from "next/navigation";
import { useState } from "react";
import { findIn } from "@/lib/data/types";
import { useData } from "./data";
import { EnsLogo, HederaLogo } from "./brand";
import { Inspector } from "./inspector";
import { NetworkCanvas, type Layer } from "./network-canvas";
import { Chip, TopBar } from "./ui";

const layers: { id: Layer; label: string }[] = [
  { id: "credit", label: "Credit" },
  { id: "market", label: "Market" },
];

export function Console() {
  const { agents, epoch, hcsTopic, mode, circle } = useData();
  const path = usePathname();
  const [layer, setLayer] = useState<Layer>("credit");
  const label = path.startsWith("/agent/") ? decodeURIComponent(path.split("/")[2]) : "agent";
  const agent = findIn(agents, label) ?? findIn(agents, "agent")!;

  const select = (l: string) => window.history.pushState(null, "", l === "agent" ? "/network" : `/agent/${l}`);

  return (
    <div className="flex min-h-full flex-col xl:h-full">
      <TopBar crumbs={["x407", "credit.x407.eth", "Network"]}>
        <Chip>
          <HederaLogo className="size-3.5 text-fg" /> hedera:testnet
        </Chip>
        <Chip>
          <EnsLogo className="size-3.5" /> ens:sepolia
        </Chip>
        <Chip>credit epoch {epoch.id}{mode === "live" && circle?.overview ? ` · circle epoch ${circle.overview.currentEpoch} (${circle.overview.phase})` : ""}</Chip>
        <Chip>hcs {hcsTopic || "—"}</Chip>
        <div className="ml-1 flex rounded-lg border border-line bg-surface p-0.5" role="tablist" aria-label="Canvas layer">
          {layers.map((l) => (
            <button
              key={l.id}
              role="tab"
              aria-selected={layer === l.id}
              onClick={() => setLayer(l.id)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${layer === l.id ? "bg-panel shadow-sm" : "text-muted hover:text-fg"}`}
            >
              {l.label}
            </button>
          ))}
        </div>
      </TopBar>
      <div className="flex min-h-0 flex-1 flex-col xl:flex-row">
        <NetworkCanvas selected={agent.label} layer={layer} onSelect={select} />
        <Inspector agent={agent} />
      </div>
    </div>
  );
}
