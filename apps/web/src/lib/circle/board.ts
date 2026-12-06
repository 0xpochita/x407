// Server-only: listings, accepts and handovers on HCS (type "offer", reason = the signed entry as JSON).
import type { Address } from "viem";
import { getAdapters } from "../data/adapters";
import { EngineError } from "../data/engine";
import { acceptText, dealsFrom, handoverText, signedBy, type Accept, type Handover } from "./deals";
import { legsOf, listingId, matchListings, open, parseListing, signedBySeller, signingText, type Signed } from "./listings";
import { currentEpoch, isMember } from "./read";

const now = () => Math.floor(Date.now() / 1000);

async function board() {
  const records = await getAdapters().hcs.read();
  const listings: Signed[] = [];
  const entries: (Accept | Handover)[] = [];
  for (const r of records) {
    if (r.type !== "offer" || !r.reason) continue;
    try {
      const v = JSON.parse(r.reason) as Signed | Accept | Handover;
      if ("kind" in v) entries.push(v);
      else listings.push(v);
    } catch {
      // not a board entry
    }
  }
  // Deals are built from every listing: an accepted deal outlives the listing's expiry.
  const deals = dealsFrom(listings, entries);
  const taken = new Set(deals.map((d) => d.id));
  return { all: listings, open: open(listings, now()).filter((l) => !taken.has(l.id)), deals };
}

async function publish(entry: object) {
  const res = await getAdapters().hcs.publish({ v: 1, type: "offer", stream: "internal-ledger", epoch: Math.max(1, await currentEpoch()), reason: JSON.stringify(entry), ts: new Date().toISOString() });
  return res.sequenceNumber;
}

export async function listings(assetType: string | null) {
  const list = (await board()).open.filter((l) => l.discoverable && (!assetType || l.assetType === assetType));
  return { decimals: 6, listings: list };
}

export async function matches(finder?: string) {
  if (finder && !/^0x[0-9a-fA-F]{40}$/.test(finder)) throw new EngineError("finder must be an EVM address");
  const rings = matchListings((await board()).open.filter((l) => l.discoverable));
  return { decimals: 6, matches: rings.map((ring) => ({ size: ring.length, listings: ring.map((l) => l.id), legs: legsOf(ring, finder) })) };
}

export async function dealList() {
  return { decimals: 6, deals: (await board()).deals };
}

export async function addListing(raw: Record<string, unknown>) {
  const { signature, ...listing } = parseListing(raw, now());
  if (!(await signedBySeller({ ...listing, signature }))) throw new EngineError(`signature must be the seller's personal_sign of ${signingText(listing)}`, 401);
  // Members only: each entry costs x407 an HCS message.
  if (!(await isMember(listing.seller as Address))) throw new EngineError("Only circle members can list", 403);
  const id = listingId(listing);
  if ((await board()).all.some((l) => l.id === id)) throw new EngineError("Listing already exists", 409);
  return { id, sequenceNumber: await publish({ ...listing, id, signature }) };
}

const hex = (v: unknown, bytes: number, name: string) => {
  if (typeof v !== "string" || v.length !== 2 + bytes * 2 || !/^0x[0-9a-fA-F]+$/.test(v)) throw new EngineError(`${name} must be ${bytes} bytes of hex`);
  return v;
};

export async function acceptListing(id: string, raw: Record<string, unknown>) {
  const buyer = hex(raw.buyer, 20, "buyer");
  const signature = hex(raw.signature, 65, "signature");
  const { open: list, deals } = await board();
  if (deals.some((d) => d.id === id)) throw new EngineError("Listing is already accepted", 409);
  const listing = list.find((l) => l.id === id);
  if (!listing) throw new EngineError("Unknown or expired listing", 404);
  if (listing.seller.toLowerCase() === buyer.toLowerCase()) throw new EngineError("The seller cannot accept its own listing");
  if (!(await signedBy(buyer, acceptText(id, buyer), signature))) throw new EngineError(`signature must be the buyer's personal_sign of ${acceptText(id, buyer)}`, 401);
  if (!(await isMember(buyer as Address))) throw new EngineError("Only circle members can accept", 403);
  const sequenceNumber = await publish({ kind: "accept", deal: id, buyer, signature });
  // Another instance may have written first; HCS order decides.
  const winner = (await board()).deals.find((d) => d.id === id);
  if (winner && winner.buyer.toLowerCase() !== buyer.toLowerCase()) throw new EngineError("Listing is already accepted", 409);
  const next =
    listing.assetClass === "A"
      ? "Seller locks the asset in the escrow for this buyer at the price; buyer then signs vouchers that raise its debt to the seller by the price."
      : "Buyer signs a voucher for the price to the seller; both sign the handover once the asset is delivered.";
  return { deal: id, sequenceNumber, next };
}

export async function handover(id: string, raw: Record<string, unknown>) {
  const evidence = raw.evidence;
  if (typeof evidence !== "string" || !evidence || evidence.length > 200) throw new EngineError("evidence must be a string of 1 to 200 characters");
  const sellerSignature = hex(raw.sellerSignature, 65, "sellerSignature");
  const buyerSignature = hex(raw.buyerSignature, 65, "buyerSignature");
  const deal = (await board()).deals.find((d) => d.id === id);
  if (!deal) throw new EngineError("Unknown deal", 404);
  if (deal.assetClass === "A") throw new EngineError("An on-chain asset is released by the escrow, not by handover", 409);
  if (deal.handedOver) throw new EngineError("Deal is already handed over", 409);
  const text = handoverText(id, evidence);
  if (!(await signedBy(deal.seller, text, sellerSignature)) || !(await signedBy(deal.buyer, text, buyerSignature))) throw new EngineError(`Both seller and buyer must personal_sign ${text}`, 401);
  return { deal: id, sequenceNumber: await publish({ kind: "handover", deal: id, evidence, sellerSignature, buyerSignature }) };
}
