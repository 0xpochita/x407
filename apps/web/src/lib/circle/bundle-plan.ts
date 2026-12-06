// Agreed deals -> the parties, legs and salt of one barter bundle (pure).
import { keccak256, toBytes } from "viem";
import { notReady, type Deal } from "./deals";
import { mergeLegs, saleLegs, type Leg, type Signed } from "./listings";

export function planLegs(ids: string[], deals: Deal[], listings: Signed[], now: number, window: number) {
  if (!ids.length || ids.length > 6 || new Set(ids).size !== ids.length) throw new Error("deals must be 1 to 6 different deal ids");
  const legs: Leg[] = mergeLegs(ids.flatMap((id) => {
    const deal = deals.find((d) => d.id === id);
    const listing = listings.find((l) => l.id === id);
    if (!deal || !listing) throw new Error(`Unknown deal ${id}`);
    const waiting = notReady(deal, now, window);
    if (waiting) throw new Error(`Deal ${id}: ${waiting}`);
    return saleLegs(listing, deal.price, deal.buyer, deal.finder);
  }));
  const parties = [...new Map(legs.flatMap((l) => [l.debtor, l.creditor]).map((a) => [a.toLowerCase(), a])).values()];
  if (legs.length > 8 || parties.length > 8) throw new Error("A bundle holds at most 8 legs and 8 parties; split the deals");
  return { legs, parties };
}

export const saltOf = (ids: string[], epoch: number) => keccak256(toBytes(JSON.stringify([ids, epoch])));
