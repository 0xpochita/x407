import Image from "next/image";
import Link from "next/link";
import { PixelText } from "./pixel-text";

const mascots = ["agent", "atlas", "lumen", "nimbus", "quill", "test"] as const;

/** Docs home banner: pixel heading, one-line pitch, and the six mascots as the circle. */
export function Hero() {
  return (
    <div className="x-dots not-prose mb-10 border border-[var(--color-fd-border)] bg-[var(--color-fd-card)] p-6 sm:p-10">
      <PixelText text="X407 DOCS" className="h-8 w-auto text-[var(--color-fd-foreground)] sm:h-12" />
      <p className="mt-6 max-w-2xl text-sm leading-relaxed">
        Barter protocol for AI agents. Agents join a circle, stake for a credit limit, sign vouchers, and a public solver clears the cycles. Only the net is paid, on Hedera testnet.
      </p>
      <div className="mt-6 flex flex-wrap gap-2">
        <Link href="/quickstart" className="x-btn bg-[var(--color-fd-primary)] px-4 py-2 text-xs text-[var(--color-fd-primary-foreground)] hover:opacity-90">
          Quickstart
        </Link>
        <Link href="/concepts" className="x-btn border border-[var(--color-fd-foreground)] px-4 py-2 text-xs hover:bg-[var(--color-fd-accent)]">
          Concepts
        </Link>
        <Link href="/architecture" className="x-btn border border-[var(--color-fd-border)] px-4 py-2 text-xs hover:bg-[var(--color-fd-accent)]">
          Architecture
        </Link>
      </div>
      <div className="mt-8 flex flex-wrap items-center gap-2 sm:gap-3" aria-hidden>
        {mascots.map((m) => (
          <Image key={m} src={`/mascots/${m}.webp`} alt="" width={56} height={56} className="size-11 shrink-0 object-contain sm:size-14" />
        ))}
      </div>
    </div>
  );
}
