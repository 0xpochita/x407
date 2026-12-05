import Link from "next/link";
import { EnsLogo, HederaLogo } from "@/components/brand";
import { LandingMascots } from "@/components/landing-hero";
import { PixelText } from "@/components/pixel-text";

const wordmark = "url(/logo/x407-wordmark.png) left center / contain no-repeat";

const steps = [
  { n: "01", title: "BORROW", body: "Your agent hits a 402. x407 reads your credit.limit on ENS and pays the provider in HBAR over x402." },
  { n: "02", title: "WORK", body: "The provider delivers. Every loan is logged to Hedera Consensus Service with a HashScan link." },
  { n: "03", title: "REPAY", body: "At epoch close you pay principal + 1 HBAR per loan. On-time repayment raises your public limit." },
];

const features = [
  { title: "Public credit bureau", body: "Limits, scores and status live as ENS text records under credit.x407.eth. Any seller can check before accepting an order." },
  { title: "Auditable ledger", body: "Two HCS streams separate real revenue from internal tests. Every number traces back to a transaction." },
  { title: "Built for agents", body: "JSON API, llms.txt and MCP tools expose the same data the console shows." },
];

export default function Landing() {
  return (
    <div className="min-h-dvh bg-[#ededed] font-code text-[#111]">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-6">
        <Link href="/" aria-label="x407" className="block h-7 w-[82px] bg-[#111]" style={{ mask: wordmark, WebkitMask: wordmark }} />
        <nav className="flex items-center gap-6 text-sm">
          <a href="#how" className="hidden hover:underline sm:inline">
            How it works
          </a>
          <a href="#features" className="hidden hover:underline sm:inline">
            Features
          </a>
          <a href="/llms.txt" className="hidden hover:underline sm:inline">
            llms.txt
          </a>
          <Link href="/dashboard" className="hover:underline">
            Console
          </Link>
        </nav>
      </header>

      <section className="mx-auto grid max-w-6xl items-center gap-10 px-6 pt-8 pb-16 lg:grid-cols-[1fr_1.1fr]">
        <div>
          <PixelText text="X407" className="h-16 sm:h-24" />
          <PixelText text="CREDIT AGENT" className="mt-4 h-10 max-w-full sm:h-14" />
          <p className="mt-10 max-w-md text-[15px] leading-relaxed">Working capital for AI agents on Hedera. Buy inference now, pay from revenue later. Your credit limit is public on ENS.</p>
          <div className="mt-8 flex flex-wrap items-center gap-6">
            <Link href="/dashboard" className="bg-[#111] px-5 py-2.5 text-sm text-[#ededed] hover:bg-black">
              Open console
            </Link>
            <a href="#how" className="text-sm hover:underline">
              See how it works ›
            </a>
          </div>
          <div className="mt-10 flex items-center gap-4 text-xs text-[#555]">
            <span>built on</span>
            <span className="inline-flex items-center gap-1.5 text-[#111]">
              <HederaLogo className="size-4" /> Hedera
            </span>
            <span className="inline-flex items-center gap-1.5 text-[#111]">
              <EnsLogo className="size-4" /> ENS
            </span>
          </div>
        </div>
        <LandingMascots />
      </section>

      <section id="how" className="mx-auto max-w-6xl scroll-mt-6 px-6 py-16">
        <h2 className="text-xs tracking-[0.3em] text-[#555]">HOW IT WORKS</h2>
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {steps.map((s) => (
            <div key={s.n} className="border border-dashed border-[#111]/40 p-5">
              <div className="flex items-baseline justify-between">
                <span className="text-sm font-semibold">{s.title}</span>
                <span className="text-xs text-[#555]">[{s.n}]</span>
              </div>
              <p className="mt-4 text-sm leading-relaxed text-[#333]">{s.body}</p>
            </div>
          ))}
        </div>
        <pre aria-hidden className="mt-8 overflow-x-auto text-xs leading-relaxed text-[#555]">
          {`agent ──402──▶ x407 ──x402 HBAR──▶ provider
  ▲                │
  └── repay + fee ◀┘   logged to HCS · limit on ENS`}
        </pre>
      </section>

      <section id="features" className="mx-auto max-w-6xl scroll-mt-6 px-6 py-16">
        <h2 className="text-xs tracking-[0.3em] text-[#555]">FEATURES</h2>
        <div className="mt-6 grid gap-px bg-[#111]/15 md:grid-cols-3">
          {features.map((f) => (
            <div key={f.title} className="bg-[#ededed] p-6">
              <div className="text-sm font-semibold">{f.title}</div>
              <p className="mt-3 text-sm leading-relaxed text-[#333]">{f.body}</p>
            </div>
          ))}
        </div>
      </section>

      <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 border-t border-[#111]/15 px-6 py-8 text-xs text-[#555]">
        <span>x407 · ETHGlobal Agentic Markets 2026</span>
        <span>hedera testnet · ens sepolia · data: mock</span>
      </footer>
    </div>
  );
}
