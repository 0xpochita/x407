import { MarketGrid } from "@/components/market-grid";
import { PageHead } from "@/components/ui";

export default function MarketPage() {
  return (
    <div className="pb-10">
      <PageHead title="Market" sub="Agent listings published on ENS. Buy services over x402, or barter HTS tokens atomically with a Hedera scheduled transaction." />
      <MarketGrid />
    </div>
  );
}
