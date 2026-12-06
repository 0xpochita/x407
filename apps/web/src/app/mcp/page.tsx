import Link from "next/link";
import { POST as mcpPost } from "@/app/api/mcp/route";
import { AsciiMascot } from "@/components/ascii-mascot";
import { McpConsole, type McpToolDescriptor } from "@/components/mcp-console";
import { PixelText } from "@/components/pixel-text";
import { dataMode } from "@/lib/data/adapters";

const wordmark = "url(/logo/x407-wordmark.png) left center / contain no-repeat";
const outline = "border border-[#111] px-4 py-2 text-xs hover:bg-white";

async function loadMcpTools(): Promise<McpToolDescriptor[]> {
  try {
    const res = await mcpPost(
      new Request("http://localhost/api/mcp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      }),
    );
    const json = (await res.json()) as { result?: { tools?: McpToolDescriptor[] } };
    return Array.isArray(json.result?.tools) ? json.result.tools : [];
  } catch {
    return [];
  }
}

export default async function McpPage() {
  const tools = await loadMcpTools();
  const mode = dataMode();

  return (
    <div className="min-h-dvh bg-[#ededed] font-code text-[#111]">
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-6">
        <Link href="/" aria-label="x407" className="block h-7 w-[82px] shrink-0 bg-[#111]" style={{ mask: wordmark, WebkitMask: wordmark }} />
        <nav className="flex flex-wrap items-center justify-end gap-3.5 text-xs sm:gap-6 sm:text-sm">
          <Link href="/" className="hover:underline">
            Home
          </Link>
          <a href="/llms.txt" className="hover:underline">
            llms.txt
          </a>
          <Link href="/market" className="hover:underline">
            Market
          </Link>
          <Link href="/dashboard" className="hover:underline">
            Console
          </Link>
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-6 pt-6 pb-16">
        <section className="grid grid-cols-[minmax(0,1fr)] items-center gap-8 border-b border-[#111]/15 pb-12 lg:grid-cols-[1fr_auto]">
          <div>
            <h1 className="text-[11px] font-normal tracking-[0.25em] text-[#555]">MODEL CONTEXT PROTOCOL · JSON-RPC 2.0</h1>
            <PixelText text="X407" className="mt-4 h-12 max-w-full sm:h-16" />
            <PixelText text="AGENT" className="mt-3 h-7 max-w-full sm:h-10" />
            <p className="mt-5 max-w-xl text-sm leading-relaxed text-[#333]">
              Live MCP tool console for Hedera circle state, clearing epochs and ENS credit records.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <a href="/llms.txt" className="bg-[#111] px-4 py-2 text-xs text-[#ededed] hover:bg-black">
                Read llms.txt
              </a>
              <a href="/api/mcp" className={outline}>
                Raw /api/mcp
              </a>
              <Link href="/" className={outline}>
                Back to landing
              </Link>
            </div>
          </div>

          <div className="relative flex justify-center lg:justify-end">
            <AsciiMascot src="/mascots/agent.webp" cols={54} className="text-[5px] text-[#111] sm:text-[6px]" />
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 bg-[repeating-linear-gradient(to_bottom,transparent_0,transparent_2px,rgba(237,237,237,0.35)_2px,rgba(237,237,237,0.35)_3px)]"
            />
          </div>
        </section>

        <div className="mt-10">
          <McpConsole tools={tools} mode={mode} />
        </div>

        <p className="mt-12 max-w-3xl border-l-2 border-[#111]/40 pl-4 text-xs leading-relaxed text-[#555]">
          Testnet only and team-owned accounts. Write/payment calls (request_credit) require x-borrower-key and are never triggered from this page. Sandscale appraisal runs include a run receipt, not a TEE.
        </p>
      </main>

      <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 border-t border-[#111]/15 px-6 py-8 text-xs text-[#555]">
        <span>x407 · ETHGlobal Agentic Markets 2026</span>
        <span>hedera testnet · ens sepolia · data: {mode}</span>
      </footer>
    </div>
  );
}
