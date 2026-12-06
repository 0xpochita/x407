"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { EnsLogo, HederaLogo } from "./brand";
import { Icon } from "./icons";

export type McpToolSchema = {
  type?: string;
  properties?: Record<string, { type?: string; description?: string; enum?: string[]; minimum?: number }>;
  required?: string[];
};

export type McpToolDescriptor = {
  name: string;
  description: string;
  inputSchema?: McpToolSchema;
};

type PresetId = "circle_state" | "epoch_report" | "find_offers" | "check_credit";

type PresetDef = {
  id: PresetId;
  label: string;
  short: string;
  target: "hedera" | "ens";
  argLabel?: string;
  defaultValue?: string;
  inputType?: "number" | "text";
  pill: string;
};

const PRESETS: PresetDef[] = [
  { id: "circle_state", label: "circle_state", short: "Circle epoch, stake & reserve", target: "hedera", pill: "circle_state()" },
  { id: "epoch_report", label: "epoch_report", short: "Cleared cycles & cash remainder", target: "hedera", argLabel: "epoch", defaultValue: "207", inputType: "number", pill: "epoch 207" },
  { id: "find_offers", label: "find_offers", short: "Active ENSv2 marketplace offers", target: "ens", pill: "find_offers()" },
  { id: "check_credit", label: "check_credit", short: "ENS limit, score & status", target: "ens", argLabel: "name", defaultValue: "nimbus", inputType: "text", pill: "nimbus.credit" },
];

const WRITE_TOOLS = new Set(["request_credit"]);

const FLOW_EDGES = [
  { id: "req", d: "M166 110 L364 110" },
  { id: "net", d: "M436 110 L634 110" },
] as const;

const ease = (p: number) => (p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2);

function summarizeInputs(schema?: McpToolSchema): string[] {
  const props = schema?.properties ?? {};
  const req = new Set(schema?.required ?? []);
  const entries = Object.entries(props);
  if (entries.length === 0) return ["no inputs"];
  return entries.map(([k, v]) => {
    const kind = v.enum ? v.enum.join("|") : v.type ?? "any";
    const min = v.minimum !== undefined ? ` ≥ ${v.minimum}` : "";
    return `${k}${req.has(k) ? "*" : "?"}: ${kind}${min}`;
  });
}

function formatCell(val: unknown): string {
  if (val === null || val === undefined) return "—";
  if (typeof val === "string" || typeof val === "number" || typeof val === "boolean") return String(val);
  if (Array.isArray(val)) return `${val.length} item${val.length === 1 ? "" : "s"}`;
  return JSON.stringify(val);
}

function formatMusd(val: unknown): string {
  if (val === null || val === undefined || val === "") return "—";
  const n = Number(val);
  if (!Number.isFinite(n)) return formatCell(val);
  return `${Number((n / 1e6).toFixed(6))} mUSD`;
}

function extractSummaryRows(tool: PresetId, data: unknown): { key: string; value: string }[] {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return [{ key: "Result", value: formatCell(data) }];
  }
  const obj = data as Record<string, unknown>;
  if (typeof obj.error === "string") return [{ key: "Error", value: obj.error }];

  if (tool === "circle_state") {
    const now = (obj.now ?? {}) as Record<string, unknown>;
    const params = (obj.params ?? {}) as Record<string, unknown>;
    return [
      { key: "Circle", value: formatCell(obj.circle) },
      { key: "Epoch · phase", value: `${formatCell(obj.currentEpoch ?? now.epoch)} · ${formatCell(obj.phase ?? now.phase)}` },
      { key: "Members", value: formatCell(obj.members) },
      { key: "Reserve fund", value: formatMusd(obj.reserveFund) },
      { key: "Limit / fee (bps)", value: `${formatCell(params.limitBps)} / ${formatCell(params.feeBps)}` },
      { key: "Token", value: formatCell(obj.token) },
    ];
  }

  if (tool === "epoch_report") {
    const totals = (obj.totals ?? {}) as Record<string, unknown>;
    const cycles = Array.isArray(obj.cycles) ? obj.cycles : [];
    const edges = Array.isArray(obj.edges) ? obj.edges : [];
    return [
      { key: "Epoch · phase", value: `${formatCell(obj.epoch)} · ${formatCell(obj.phase)}` },
      { key: "Gross", value: formatMusd(totals.gross) },
      { key: "Cleared", value: formatMusd(totals.cleared) },
      { key: "Paid", value: formatMusd(totals.paid) },
      { key: "Remaining / slashed", value: `${formatMusd(totals.remaining)} / ${formatMusd(totals.slashed)}` },
      { key: "Cycles / edges", value: `${cycles.length} / ${edges.length}` },
    ];
  }

  if (tool === "find_offers") {
    const offers = Array.isArray(obj.offers) ? obj.offers : [];
    const rows: { key: string; value: string }[] = [
      { key: "Offers", value: String(offers.length) },
      ...(obj.source !== undefined ? [{ key: "Source", value: formatCell(obj.source) }] : []),
    ];
    for (const item of offers.slice(0, 4)) {
      if (item && typeof item === "object") {
        const o = item as Record<string, unknown>;
        const offer = (o.offer ?? {}) as Record<string, unknown>;
        const price = offer.priceHbar !== undefined ? ` · ${offer.priceHbar} HBAR` : "";
        rows.push({
          key: formatCell(o.name).replace(/\.credit\.x407\.eth$/, ""),
          value: `${formatCell(offer.title)}${price} (${formatCell(offer.kind)})`,
        });
      }
    }
    return rows;
  }

  if (tool === "check_credit") {
    return [
      { key: "Name", value: formatCell(obj.name) },
      { key: "Status", value: formatCell(obj.status) },
      { key: "Eligible", value: formatCell(obj.eligible) },
      { key: "Limit (HBAR)", value: formatCell(obj.limit) },
      { key: "Score", value: formatCell(obj.score) },
      { key: "Hedera account", value: formatCell(obj.hederaAccount) },
      { key: "Source", value: formatCell(obj.source) },
    ];
  }

  return Object.entries(obj)
    .slice(0, 8)
    .map(([key, value]) => ({ key, value: formatCell(value) }));
}

function CopyBlock({ label, code }: { label: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="min-w-0 border border-dashed border-[#111]/35 bg-white/50 p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] tracking-[0.2em] text-[#555]">{label}</span>
        <button
          type="button"
          onClick={onCopy}
          className="inline-flex items-center gap-1.5 border border-[#111]/40 bg-[#ededed] px-2.5 py-1 text-[11px] text-[#111] hover:bg-white"
        >
          <Icon name={copied ? "check" : "copy"} className="size-3" />
          <span>{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>
      <pre className="mt-2.5 overflow-x-auto text-xs leading-relaxed text-[#111]">{code}</pre>
    </div>
  );
}

const EMPTY_SUBSCRIBE = () => () => {};
const getClientOrigin = () => window.location.origin;
const getServerOrigin = () => "https://x407-live.vercel.app";

export function McpConsole({ tools, mode }: { tools: McpToolDescriptor[]; mode: "live" | "mock" }) {
  const origin = useSyncExternalStore(EMPTY_SUBSCRIBE, getClientOrigin, getServerOrigin);
  const [selected, setSelected] = useState<PresetId>("circle_state");
  const [argValues, setArgValues] = useState<Record<string, string>>({
    epoch_report: "207",
    check_credit: "nimbus",
  });
  const [loading, setLoading] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [leg, setLeg] = useState<0 | 1>(0); // 0 = agent -> /api/mcp, 1 = /api/mcp -> hedera/ens
  const [rpcError, setRpcError] = useState<string | null>(null);
  const [resultData, setResultData] = useState<unknown>(null);
  const [rawJson, setRawJson] = useState<string | null>(null);
  const [lastTool, setLastTool] = useState<PresetId | null>(null);

  const packet = useRef<SVGGElement>(null);
  const pathRefs = useRef<Record<string, SVGPathElement | null>>({});

  const endpointUrl = `${origin}/api/mcp`;
  const clientConfig = useMemo(
    () =>
      JSON.stringify(
        {
          mcpServers: {
            x407: {
              type: "http",
              url: endpointUrl,
            },
          },
        },
        null,
        2,
      ),
    [endpointUrl],
  );

  const activePreset = PRESETS.find((p) => p.id === selected)!;
  const activeIdx = PRESETS.findIndex((p) => p.id === selected);

  useEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const edgeId = leg === 0 ? "req" : "net";
    const path = pathRefs.current[edgeId];
    const g = packet.current;
    if (!path || !g) return;
    const total = path.getTotalLength();
    const dur = still ? 1 : 950;
    const hold = still ? 2400 : 750;
    const start = performance.now();
    let raf = 0;
    const frame = (t: number) => {
      const p = Math.min(1, (t - start) / dur);
      // Keep the pill centered along the clear gap between node borders (0.36..0.64) so it never covers a mascot.
      const frac = still ? 0.5 : 0.36 + ease(p) * 0.28;
      const pt = path.getPointAtLength(frac * total);
      g.setAttribute("transform", `translate(${pt.x.toFixed(1)} ${pt.y.toFixed(1)})`);
      if (t - start < dur + hold) raf = requestAnimationFrame(frame);
      else if (playing) setLeg((n) => (n === 0 ? 1 : 0));
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [leg, playing, selected]);

  const invokeTool = useCallback(async (toolId: PresetId, rawVal: string) => {
    const preset = PRESETS.find((p) => p.id === toolId)!;
    let args: Record<string, unknown> = {};
    if (preset.argLabel === "epoch") {
      const parsed = Number(rawVal);
      if (!Number.isInteger(parsed) || parsed < 1) {
        setRpcError("epoch must be a positive integer");
        return;
      }
      args = { epoch: parsed };
    } else if (preset.argLabel === "name") {
      const trimmed = rawVal.trim();
      if (!trimmed) {
        setRpcError("name is required");
        return;
      }
      args = { name: trimmed };
    }

    setLoading(true);
    setRpcError(null);
    setLeg(0);
    try {
      const res = await fetch("/api/mcp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: Date.now(),
          method: "tools/call",
          params: { name: toolId, arguments: args },
        }),
      });
      const rpc = (await res.json()) as {
        error?: { message?: string };
        result?: { isError?: boolean; content?: { text?: string }[] };
      };
      setRawJson(JSON.stringify(rpc, null, 2));
      setLastTool(toolId);
      if (rpc.error) {
        setRpcError(rpc.error.message ?? "JSON-RPC error");
        setResultData(null);
        return;
      }
      const text = rpc.result?.content?.[0]?.text ?? "";
      let parsed: unknown = text;
      try {
        parsed = JSON.parse(text);
      } catch {
        // keep raw string
      }
      setResultData(parsed);
      if (rpc.result?.isError) {
        setRpcError(typeof (parsed as { error?: unknown })?.error === "string" ? String((parsed as { error: string }).error) : "Tool returned an error");
      }
    } catch (err) {
      setRpcError(err instanceof Error ? err.message : "Request failed");
      setResultData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  const runTool = useCallback(
    (toolId: PresetId) => {
      const preset = PRESETS.find((p) => p.id === toolId)!;
      const rawVal = argValues[toolId] ?? preset.defaultValue ?? "";
      return invokeTool(toolId, rawVal);
    },
    [argValues, invokeTool],
  );

  useEffect(() => {
    let cancelled = false;
    fetch("/api/mcp", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "circle_state", arguments: {} } }),
    })
      .then((res) => res.json())
      .then((rpc: { error?: { message?: string }; result?: { isError?: boolean; content?: { text?: string }[] } }) => {
        if (cancelled) return;
        setRawJson(JSON.stringify(rpc, null, 2));
        setLastTool("circle_state");
        if (rpc.error) {
          setRpcError(rpc.error.message ?? "JSON-RPC error");
          return;
        }
        const text = rpc.result?.content?.[0]?.text ?? "";
        try {
          setResultData(JSON.parse(text));
        } catch {
          setResultData(text);
        }
      })
      .catch(() => {
        // Keep initial panel quiet if offline during prerender/test
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const rows = useMemo(() => {
    if (!lastTool || resultData === null) return [];
    return extractSummaryRows(lastTool, resultData);
  }, [lastTool, resultData]);

  const pillLabel =
    leg === 0
      ? activePreset.id === "epoch_report"
        ? `epoch ${argValues.epoch_report || "207"}`
        : activePreset.pill
      : activePreset.target === "ens"
        ? "credit.x407.eth"
        : "mirror · RPC";
  const stepCaption =
    leg === 0
      ? `agent calls ${activePreset.label} over POST /api/mcp`
      : activePreset.id === "find_offers"
        ? "reads ENSv2 marketplace offers on Sepolia"
        : activePreset.target === "ens"
          ? "reads ENSv2 credit record on Sepolia"
          : "reads live circle state from Hedera testnet";

  return (
    <div className="space-y-14">
      <section aria-labelledby="mcp-try">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="mcp-try" className="text-xs tracking-[0.3em] text-[#555]">
            TRY READ-ONLY TOOLS
          </h2>
          <span className="text-xs text-[#555]">live POST /api/mcp · no writes or tx</span>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {PRESETS.map((p, i) => {
            const active = p.id === selected;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setSelected(p.id);
                  void runTool(p.id);
                }}
                className={`border p-4 text-left transition ${
                  active ? "border-solid border-[#111] bg-white" : "border-dashed border-[#111]/40 hover:bg-white/50"
                }`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm font-semibold">{p.label}</span>
                  <span className={`text-xs ${active ? "text-[#111]" : "text-[#555]"}`}>[0{i + 1}]</span>
                </div>
                <p className="mt-2 text-xs text-[#555]">{p.short}</p>
              </button>
            );
          })}
        </div>

        <div className="mt-4 border border-[#111]/20 bg-white/50">
          <svg viewBox="0 0 800 220" className="w-full" role="img" aria-label="Animated MCP tool request flow">
            <defs>
              <pattern id="mcp-grid" width="16" height="16" patternUnits="userSpaceOnUse">
                <circle cx="1" cy="1" r="0.8" fill="#111" opacity="0.12" />
              </pattern>
            </defs>
            <rect width="800" height="220" fill="url(#mcp-grid)" />

            {FLOW_EDGES.map((e, idx) => {
              const on = idx === leg;
              return (
                <path
                  key={e.id}
                  ref={(el) => {
                    pathRefs.current[e.id] = el;
                  }}
                  d={e.d}
                  fill="none"
                  stroke="#111"
                  strokeOpacity={on ? 0.9 : 0.22}
                  strokeWidth={on ? 1.6 : 1}
                  strokeDasharray="5 6"
                  className={on ? "flow-dash" : undefined}
                />
              );
            })}

            <g transform="translate(130 110)">
              {leg === 0 && <circle r="44" fill="none" stroke="#111" strokeOpacity="0.35" className="node-pulse" />}
              <circle r="36" fill="#fff" stroke="#111" strokeOpacity={leg === 0 ? 1 : 0.35} strokeWidth={leg === 0 ? 1.5 : 1} />
              <foreignObject x="-26" y="-26" width="52" height="52">
                <div className="grid size-[52px] place-items-center">
                  <Image src="/mascots/nimbus.webp" alt="" width={46} height={46} />
                </div>
              </foreignObject>
              <text y="54" textAnchor="middle" className="fill-[#111] text-[12px] font-semibold">
                agent
              </text>
              <text y="69" textAnchor="middle" className="fill-[#777] text-[10px]">
                MCP client
              </text>
            </g>

            <g transform="translate(400 110)">
              <circle r="44" fill="none" stroke="#111" strokeOpacity="0.35" className="node-pulse" />
              <circle r="36" fill="#fff" stroke="#111" strokeWidth="1.5" />
              <foreignObject x="-26" y="-26" width="52" height="52">
                <div className="grid size-[52px] place-items-center">
                  <Image src="/mascots/agent.webp" alt="" width={46} height={46} />
                </div>
              </foreignObject>
              <text y="54" textAnchor="middle" className="fill-[#111] text-[12px] font-semibold">
                /api/mcp
              </text>
              <text y="69" textAnchor="middle" className="fill-[#777] text-[10px]">
                JSON-RPC 2.0
              </text>
            </g>

            <g transform="translate(670 110)">
              {leg === 1 && <circle r="44" fill="none" stroke="#111" strokeOpacity="0.35" className="node-pulse" />}
              <circle r="36" fill="#fff" stroke="#111" strokeOpacity={leg === 1 ? 1 : 0.35} strokeWidth={leg === 1 ? 1.5 : 1} />
              <foreignObject x="-20" y="-20" width="40" height="40">
                <div className={`grid size-10 place-items-center transition ${leg === 1 ? "" : "opacity-65 grayscale"}`}>
                  {activePreset.target === "ens" ? <EnsLogo className="size-8" /> : <HederaLogo className="size-8 text-[#111]" />}
                </div>
              </foreignObject>
              <text y="54" textAnchor="middle" className="fill-[#111] text-[12px] font-semibold">
                {activePreset.target === "ens" ? "ENS" : "Hedera"}
              </text>
              <text y="69" textAnchor="middle" className="fill-[#777] text-[10px]">
                {activePreset.target === "ens" ? "credit.x407.eth" : "circle · mirror"}
              </text>
            </g>

            <g ref={packet} transform={`translate(${leg === 0 ? 265 : 535} 110)`}>
              <rect x={-pillLabel.length * 3.6 - 12} y="-13" width={pillLabel.length * 7.2 + 24} height="26" rx="4" fill="#111" />
              <text x="0" y="4" textAnchor="middle" className="fill-[#ededed] text-[11px]">
                {pillLabel}
              </text>
            </g>
          </svg>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5 border-t border-[#111]/15 px-4 py-3 text-xs">
            <button
              type="button"
              onClick={() => setPlaying(!playing)}
              className="order-1 shrink-0 border border-[#111]/30 px-2.5 py-1 hover:bg-white"
              aria-label={playing ? "Pause flow" : "Play flow"}
            >
              {playing ? "❚❚ pause" : "▶ play"}
            </button>
            <div className="order-3 min-w-0 basis-full leading-relaxed sm:order-2 sm:flex-1 sm:basis-auto" aria-live="polite">
              <span className="text-[#999]">&gt; [0{activeIdx + 1}/0{PRESETS.length}] </span>
              {loading ? `running ${activePreset.label}…` : stepCaption}
              <span className="caret ml-1 inline-block h-3 w-1.5 translate-y-0.5 bg-[#111]" />
            </div>
            <div className="order-2 ml-auto flex gap-1 sm:order-3 sm:ml-0">
              {PRESETS.map((p, i) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setSelected(p.id);
                    void runTool(p.id);
                  }}
                  aria-label={`Select ${p.label}`}
                  className={`h-1.5 transition-all ${i === activeIdx ? "w-5 bg-[#111]" : "w-1.5 bg-[#111]/25 hover:bg-[#111]/50"}`}
                />
              ))}
            </div>
          </div>

          <form
            className="flex flex-wrap items-center justify-between gap-3 border-t border-[#111]/15 bg-[#ededed]/70 px-4 py-3 text-xs"
            onSubmit={(e) => {
              e.preventDefault();
              void runTool(selected);
            }}
          >
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-[#555]">
                tool: <strong className="text-[#111]">{activePreset.label}</strong>
              </span>
              {activePreset.argLabel && (
                <label className="flex items-center gap-2">
                  <span className="text-[#555]">{activePreset.argLabel}=</span>
                  <input
                    type={activePreset.inputType ?? "text"}
                    min={activePreset.inputType === "number" ? 1 : undefined}
                    value={argValues[selected] ?? activePreset.defaultValue ?? ""}
                    onChange={(e) => setArgValues((prev) => ({ ...prev, [selected]: e.target.value }))}
                    className="w-32 border border-[#111]/40 bg-white px-2.5 py-1 text-xs text-[#111]"
                  />
                </label>
              )}
            </div>
            <button type="submit" disabled={loading} className="bg-[#111] px-4 py-1.5 text-xs text-[#ededed] hover:bg-black disabled:opacity-50">
              {loading ? "Running…" : "Run tool"}
            </button>
          </form>

          {rpcError && (
            <div className="border-t border-[#111]/15 bg-[#ededed] px-4 py-2.5 text-xs text-[#111]">Error: {rpcError}</div>
          )}

          {!rpcError && rows.length > 0 && (
            <div
              className={`grid gap-px border-t border-[#111]/15 bg-[#111]/15 ${
                rows.length === 1 ? "grid-cols-1" : "sm:grid-cols-2 lg:grid-cols-3"
              }`}
            >
              {rows.map((r) => (
                <div key={r.key} className="min-w-0 bg-[#ededed] p-4">
                  <div className="text-[10px] tracking-[0.2em] text-[#555] uppercase">{r.key}</div>
                  <div className="mt-1.5 break-all text-sm font-semibold tabular-nums text-[#111]">{r.value}</div>
                </div>
              ))}
            </div>
          )}

          {rawJson && (
            <details className="border-t border-[#111]/15 bg-[#ededed]">
              <summary className="px-4 py-2.5 text-xs text-[#555] hover:text-[#111]">Raw JSON-RPC response</summary>
              <pre className="max-h-72 overflow-auto border-t border-[#111]/10 bg-white/50 p-4 text-[11px] leading-relaxed text-[#111]">
                {rawJson}
              </pre>
            </details>
          )}
        </div>
      </section>

      <section aria-labelledby="mcp-connect">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="mcp-connect" className="text-xs tracking-[0.3em] text-[#555]">
            CONNECT AN AGENT
          </h2>
          <span className="text-xs text-[#555]">
            data: {mode} · signing off by default
          </span>
        </div>
        <div className="mt-5 grid gap-4 lg:grid-cols-3">
          <CopyBlock label="HTTP ENDPOINT" code={endpointUrl} />
          <CopyBlock label="STDIO BRIDGE" code={"node packages/mcp/dist/cli.js"} />
          <CopyBlock label="MCP CLIENT CONFIG" code={clientConfig} />
        </div>
      </section>

      <section aria-labelledby="mcp-tools">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="mcp-tools" className="text-xs tracking-[0.3em] text-[#555]">
            LIVE TOOL CATALOG · {tools.length} TOOLS
          </h2>
          <span className="text-xs text-[#555]">from POST /api/mcp tools/list</span>
        </div>

        <div className="mt-5 grid gap-px border border-[#111]/20 bg-[#111]/15 sm:grid-cols-2 lg:grid-cols-3">
          {tools.map((tool, i) => {
            const isWrite = WRITE_TOOLS.has(tool.name);
            const inputs = summarizeInputs(tool.inputSchema);
            return (
              <div key={tool.name} className="flex min-w-0 flex-col justify-between bg-[#ededed] p-5">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-semibold">{tool.name}</span>
                    <span className="shrink-0 text-[11px] text-[#555] tabular-nums">[{String(i + 1).padStart(2, "0")}]</span>
                  </div>
                  <div className="mt-1.5">
                    <span
                      className={`inline-block border px-1.5 py-0.5 text-[10px] tracking-wider uppercase ${
                        isWrite ? "border-[#111] bg-[#111] text-[#ededed]" : "border-[#111]/30 text-[#555]"
                      }`}
                    >
                      {isWrite ? "pays · x-borrower-key" : "read-only"}
                    </span>
                  </div>
                  <p className="mt-3 text-xs leading-relaxed text-[#333]">{tool.description}</p>
                </div>
                <div className="mt-4 border-t border-[#111]/10 pt-3">
                  <div className="text-[10px] tracking-[0.2em] text-[#555]">INPUTS</div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {inputs.map((inp) => (
                      <code key={inp} className="border border-[#111]/15 bg-white/60 px-1.5 py-0.5 text-[11px] text-[#111]">
                        {inp}
                      </code>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
