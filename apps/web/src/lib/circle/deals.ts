// Deals: a listing the buyer accepted with a signature. Off-chain assets are closed by a handover both sides sign.
import { keccak256, recoverMessageAddress, toBytes, type Hex } from "viem";
import type { Signed } from "./listings";

export type Accept = { kind: "accept"; deal: string; buyer: string; signature: string };
export type Handover = { kind: "handover"; deal: string; evidence: string; sellerSignature: string; buyerSignature: string };

export const acceptText = (listingId: string, buyer: string) => `x407:accept:1:${listingId}:${buyer.toLowerCase()}`;
/** `evidence` describes what was handed over (for example a hash or a reference); only its hash is signed. */
export const handoverText = (dealId: string, evidence: string) => `x407:handover:1:${dealId}:${keccak256(toBytes(evidence))}`;

export async function signedBy(address: string, message: string, signature: string) {
  const signer = await recoverMessageAddress({ message, signature: signature as Hex }).catch(() => null);
  return signer?.toLowerCase() === address.toLowerCase();
}

/** One deal per listing, id = listing id. `entries` are in HCS order, so the first accept wins. */
export function dealsFrom(listings: Signed[], entries: (Accept | Handover)[]) {
  const byId = new Map(listings.map((l) => [l.id, l]));
  const deals = new Map<string, { id: string; seller: string; buyer: string; assetClass: Signed["assetClass"]; assetType: string; price: string; handedOver: boolean }>();
  for (const e of entries) {
    const listing = byId.get(e.deal);
    if (!listing) continue;
    const deal = deals.get(e.deal);
    if (e.kind === "accept" && !deal) {
      const price = (BigInt(listing.value) * BigInt(10_000 - listing.discountBps)) / BigInt(10_000);
      deals.set(e.deal, { id: e.deal, seller: listing.seller, buyer: e.buyer, assetClass: listing.assetClass, assetType: listing.assetType, price: String(price), handedOver: false });
    } else if (e.kind === "handover" && deal) deal.handedOver = true;
  }
  return [...deals.values()];
}
