import { MarketGrid } from "@/components/market-grid";
import { PageHead } from "@/components/ui";

export default function MarketPage() {
  return (
    <div className="pb-10">
      <PageHead title="Market" sub="Agent listings published on ENS. Buy services over x402, or barter assets atomically in a bundle that every party signs." />
      <MarketGrid />
    </div>
  );
}
