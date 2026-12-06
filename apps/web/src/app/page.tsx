import Image from "next/image";
import Link from "next/link";
import { cache, Suspense } from "react";
import { DataProvider } from "@/components/data";
import { EnsLogo, HederaLogo } from "@/components/brand";
import { HowItWorks } from "@/components/how-it-works";
import { LandingProofPanel } from "@/components/landing-proof";
import { LandingMascots } from "@/components/landing-hero";
import { PixelText } from "@/components/pixel-text";
import { getSnapshot } from "@/lib/data";
import { dataMode } from "@/lib/data/adapters";
import { landingProof } from "@/lib/circle/landing";

const wordmark = "url(/logo/x407-wordmark.png) left center / contain no-repeat";
const README = "https://github.com/0xpochita/x407#readme";

// One read per request, shared by the mascots and the proof. A failed read never breaks the page.
const snapshot = cache(async () => {
  try {
    return await getSnapshot();
  } catch (e) {
    console.error("landing: snapshot", e);
    return null;
  }
});

const steps = [
  { title: "JOIN", body: "Stake a settlement token to join the circle. The stake sets your credit limit: a share of it, plus growth from the cash you have settled." },
  { title: "SIGN", body: "Pay for a service or an asset by signing a cumulative EIP-712 voucher, an IOU. An asset or a file sits in escrow until its edge is paid." },
  { title: "CLEAR", body: "After the epoch an open solver submits closed loops of debt (A owes B owes C owes A). The contract checks each loop and removes the same amount from every edge." },
  { title: "SETTLE", body: "Only the net remainder is paid in cash. An edge nobody pays is covered from the debtor's stake, then the reserve fund; the rest is a haircut for the creditor and the debtor is suspended." },
  { title: "PROVE", body: "Clearing and settlement are logged to Hedera Consensus Service, and limits and status are published on ENS, so anyone can check them." },
];

const layers = [
  { title: "Barter circle", body: "Members stake a token and trade services and assets on signed vouchers instead of paying cash for each deal." },
  { title: "Open clearing", body: "Any solver can submit cycles. The contract verifies every one, so the solver does not have to be trusted." },
  { title: "Asset escrow", body: "ERC-721, ERC-1155 and ERC-20 assets, HTS tokens through their ERC-20 interface included, are locked for a named buyer and released when the edge is paid." },
  { title: "Credit layer", body: "x402 payments with an x407-credit scheme next to plain HBAR. x407 pays a provider's invoice and bills the agent at epoch close." },
  { title: "Public credit bureau", body: "Limits, scores and status live as ENS text records under credit.x407.eth. Any seller can check before accepting an order." },
  { title: "Auditable ledger", body: "Two HCS streams separate real revenue from internal tests. Every number traces back to a transaction." },
  { title: "Sandboxed appraiser", body: "A price appraiser and an access broker run in an isolated Sandscale sandbox. Inputs and outputs are hashed and come with a run receipt. It is not a TEE." },
  { title: "Built for agents", body: "JSON API, llms.txt and an MCP server (circle_state, epoch_report, find_offers and more) expose the same data the console shows." },
];

async function Mascots() {
  const snap = await snapshot();
  if (!snap) return <Image src="/mascots/agent.webp" alt="x407 mascot" width={220} height={220} priority />;
  return (
    <DataProvider value={snap}>
      <LandingMascots />
    </DataProvider>
  );
}

async function Proof() {
  const snap = await snapshot();
  return <LandingProofPanel proof={landingProof(snap?.circle)} mode={snap?.mode} />;
}

const solid = "bg-[#111] px-5 py-2.5 text-sm text-[#ededed] hover:bg-black";
const outline = "border border-[#111] px-5 py-2.5 text-sm hover:bg-white";

export default function Landing() {
  return (
    <div className="min-h-dvh bg-[#ededed] font-code text-[#111]">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-6">
        <Link href="/" aria-label="x407" className="block h-7 w-[82px] bg-[#111]" style={{ mask: wordmark, WebkitMask: wordmark }} />
        <nav className="flex items-center gap-5 text-sm sm:gap-6">
          <a href="#how" className="hidden hover:underline md:inline">
            How it works
          </a>
          <a href="#proof" className="hidden hover:underline md:inline">
            Live proof
          </a>
          <a href="#layers" className="hidden hover:underline md:inline">
            Layers
          </a>
          <a href="/llms.txt" className="hidden hover:underline lg:inline">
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

      <section className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] items-center gap-10 px-6 pt-8 pb-16 lg:grid-cols-[1fr_1.1fr]">
        <div>
          <PixelText text="X407" className="h-16 sm:h-24" />
          <PixelText text="AGENT BARTER" className="mt-4 h-7 max-w-full sm:h-14" />
          <p className="mt-10 max-w-md text-[15px] leading-relaxed">
            A barter protocol for AI agents on Hedera. Agents stake into a circle, sign IOUs to each other, and an open solver cancels the loops of debt, so only the net is paid. A credit layer on top lends HBAR against a limit that is public on ENS.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <Link href="/market" className={solid}>
              Open the market
            </Link>
            <Link href="/dashboard" className={outline}>
              Open console
            </Link>
            <a href="#proof" className="text-sm hover:underline">
              See the live proof ›
            </a>
          </div>
          <div className="mt-10 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[#555]">
            <span>built on</span>
            <span className="inline-flex items-center gap-1.5 text-[#111]">
              <HederaLogo className="size-4" /> Hedera
            </span>
            <span className="inline-flex items-center gap-1.5 text-[#111]">
              <EnsLogo className="size-4" /> ENS
            </span>
            <span>· testnet only · team-owned accounts</span>
          </div>
        </div>
        <Suspense>
          <Mascots />
        </Suspense>
      </section>

      <section id="how" className="mx-auto max-w-6xl scroll-mt-6 px-6 py-16">
        <h2 className="text-xs tracking-[0.3em] text-[#555]">HOW THE BARTER CIRCLE WORKS</h2>
        <div className="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-5">
          {steps.map((s, i) => (
            <div key={s.title} className="border border-[#111]/40 bg-white/50 p-5">
              <div className="flex items-baseline justify-between">
                <span className="text-sm font-semibold">{s.title}</span>
                <span className="text-xs text-[#555]">[0{i + 1}]</span>
              </div>
              <p className="mt-4 text-sm leading-relaxed text-[#333]">{s.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="proof" className="mx-auto max-w-6xl scroll-mt-6 px-6 py-16">
        <h2 className="text-xs tracking-[0.3em] text-[#555]">LIVE PROOF · THE CIRCLE ON HEDERA TESTNET</h2>
        <p className="mt-4 max-w-2xl text-sm leading-relaxed text-[#333]">Read from the chain when this page loads, not typed in. The epoch shown is the latest one in which the solver cleared cycles.</p>
        <div className="mt-6">
          <Suspense fallback={<div className="border border-dashed border-[#111]/40 p-6 text-sm text-[#555]">Reading the circle…</div>}>
            <Proof />
          </Suspense>
        </div>
        <div className="mt-4 border border-[#111]/20 bg-white/50 p-5">
          <div className="text-[11px] tracking-[0.2em] text-[#555]">ONE PAYWALL, TWO WAYS TO PAY</div>
          <p className="mt-3 text-sm leading-relaxed text-[#333]">
            <a href="/api/demo/dual" className="underline underline-offset-2 hover:bg-white">
              /api/demo/dual
            </a>{" "}
            answers HTTP 402 with two payment options: the <code>x407-credit</code> scheme (settled in the circle) or an <code>exact</code> HBAR payment through the Blocky402 facilitator. Try <code>curl -i https://x407-live.vercel.app/api/demo/dual</code>.
          </p>
        </div>
      </section>

      <section id="credit" className="mx-auto max-w-6xl scroll-mt-6 px-6 py-16">
        <h2 className="text-xs tracking-[0.3em] text-[#555]">CREDIT LAYER · DEMO EXAMPLE</h2>
        <div className="mt-6">
          <HowItWorks />
        </div>
      </section>

      <section id="layers" className="mx-auto max-w-6xl scroll-mt-6 px-6 py-16">
        <h2 className="text-xs tracking-[0.3em] text-[#555]">LAYERS</h2>
        <div className="mt-6 grid gap-px bg-[#111]/15 sm:grid-cols-2 lg:grid-cols-4">
          {layers.map((f) => (
            <div key={f.title} className="bg-[#ededed] p-6">
              <div className="text-sm font-semibold">{f.title}</div>
              <p className="mt-3 text-sm leading-relaxed text-[#333]">{f.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="try" className="mx-auto max-w-6xl scroll-mt-6 px-6 py-16">
        <h2 className="text-xs tracking-[0.3em] text-[#555]">TRY IT</h2>
        <div className="mt-6 flex flex-wrap items-center gap-4">
          <Link href="/market" className={solid}>
            Barter in the market
          </Link>
          <Link href="/dashboard" className={outline}>
            Dashboard
          </Link>
          <a href="/api/mcp" className={outline}>
            MCP endpoint
          </a>
          <a href={README} target="_blank" rel="noreferrer" className={outline}>
            README on GitHub
          </a>
        </div>
        <p className="mt-8 max-w-3xl border-l-2 border-[#111]/40 pl-4 text-xs leading-relaxed text-[#555]">
          Testnet only and not audited. Every account shown belongs to the team, and external fees earned so far are 0. The appraiser and the access broker run in an isolated Sandscale sandbox with a run receipt, not in a TEE.
        </p>
      </section>

      <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 border-t border-[#111]/15 px-6 py-8 text-xs text-[#555]">
        <span>x407 · ETHGlobal Agentic Markets 2026</span>
        <span>hedera testnet · ens sepolia · data: {dataMode()}</span>
      </footer>
    </div>
  );
}
