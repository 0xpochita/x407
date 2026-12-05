// Price appraisal for a barter listing (BX). The function is self-contained on purpose:
// its source is shipped as-is into the isolated sandbox, so it may not reference anything outside itself.

export type AppraisalInput = {
  asset: { title: string; assetType: string; assetClass: "A" | "B" | "C" | "D" };
  askPrice?: number; // mUSD
  comparables: { price: number; ageDays?: number }[];
};

export type Appraisal = {
  version: "x407-appraiser/1";
  price: number;
  low: number;
  high: number;
  confidence: number; // 0..1
  verdict: "fair" | "overpriced" | "underpriced" | "no-data";
  comparables: number;
  reason: string;
};

export function appraiseRule(input: AppraisalInput): Appraisal {
  const round = (n: number) => Math.round(n * 100) / 100;
  if (!input || !input.asset || ["A", "B", "C", "D"].indexOf(input.asset.assetClass) < 0) throw new Error("assetClass must be A, B, C or D");
  const comps = (input.comparables || []).filter((c) => typeof c.price === "number" && isFinite(c.price) && c.price > 0).slice(0, 50);
  const ask = typeof input.askPrice === "number" && isFinite(input.askPrice) && input.askPrice > 0 ? input.askPrice : undefined;

  if (comps.length === 0) {
    if (ask === undefined) return { version: "x407-appraiser/1", price: 0, low: 0, high: 0, confidence: 0, verdict: "no-data", comparables: 0, reason: "No comparables and no asking price." };
    return { version: "x407-appraiser/1", price: round(ask), low: round(ask * 0.75), high: round(ask * 1.25), confidence: 0.2, verdict: "no-data", comparables: 0, reason: "No comparables; the band is the asking price ±25%." };
  }

  // Recent sales weigh more: weight halves every 30 days.
  const points = comps.map((c) => ({ price: c.price, w: Math.pow(0.5, Math.max(0, c.ageDays || 0) / 30) })).sort((a, b) => a.price - b.price);
  const total = points.reduce((s, p) => s + p.w, 0);
  const quantile = (q: number) => {
    let acc = 0;
    for (const p of points) {
      acc += p.w;
      if (acc >= q * total) return p.price;
    }
    return points[points.length - 1].price;
  };

  const mid = quantile(0.5);
  let low = quantile(0.25);
  let high = quantile(0.75);
  if (points.length < 3) {
    low = Math.min(low, mid * 0.85);
    high = Math.max(high, mid * 1.15);
  }
  const spread = mid > 0 ? (high - low) / mid : 1;
  const confidence = Math.max(0.05, Math.min(0.95, (0.3 + 0.1 * points.length) * (1 - Math.min(spread, 0.9))));
  const verdict = ask === undefined ? "fair" : ask > high ? "overpriced" : ask < low ? "underpriced" : "fair";
  const reason = `Weighted median of ${points.length} comparable(s) is ${round(mid)} mUSD (band ${round(low)}–${round(high)})` + (ask === undefined ? "." : `; asking ${round(ask)} is ${verdict}.`);
  return { version: "x407-appraiser/1", price: round(mid), low: round(low), high: round(high), confidence: round(confidence), verdict, comparables: points.length, reason };
}
