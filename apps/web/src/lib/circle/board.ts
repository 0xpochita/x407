// Server-only: listings, accepts and handovers on HCS (type "offer", reason = the signed entry as JSON).
import type { Address } from "viem";
import { dataMode, getAdapters } from "../data/adapters";
import type { HcsRecord } from "../data/contracts";
import { EngineError } from "../data/engine";
import {
  acceptText, agreeText, counterId, counterText, dealsFrom, deliveredText, handoverText, notReady, offChain, signedBy, verdictText,
  type Counter, type Entry, type Verdict,
} from "./deals";
import { legsOf, listingId, matchListings, open, parseListing, signedBySeller, signingText, type Signed } from "./listings";
import { currentEpoch, isMember } from "./read";

const now = () => Math.floor(Date.now() / 1000);
// Mock mode uses the in-memory HCS stub without requiring a deployed circle contract.
const live = () => dataMode() === "live";
const member = (address: Address) => (live() ? isMember(address) : Promise.resolve(true));

export async function board(prefetched?: HcsRecord[]) {
  const records = prefetched ?? (await getAdapters().hcs.read());
  const listings: Signed[] = [];
  const entries: Entry[] = [];
  for (const r of records) {
    if (r.type !== "offer" || !r.reason) continue;
    try {
      const v = JSON.parse(r.reason) as Signed | Entry;
      if ("kind" in v) entries.push({ ...v, at: Math.floor(Date.parse(r.ts) / 1000) });
      else listings.push(v);
    } catch {
      // not a board entry
    }
  }
  // Deals are built from every listing: an accepted deal outlives the listing's expiry.
  const deals = dealsFrom(listings, entries);
  const taken = new Set(deals.map((d) => d.id));
  const counters = entries.filter((e): e is Counter & { at: number } => e.kind === "counter");
  return { all: listings, open: open(listings, now()).filter((l) => !taken.has(l.id)), deals, counters };
}

/** Seconds a buyer has to confirm or dispute an off-chain delivery. */
export const disputeWindow = () => Number(process.env.X407_DISPUTE_WINDOW_S) || 900;

export async function publish(entry: object) {
  const epoch = live() ? Math.max(1, await currentEpoch()) : 1;
  const res = await getAdapters().hcs.publish({ v: 1, type: "offer", stream: "internal-ledger", epoch, reason: JSON.stringify(entry), ts: new Date().toISOString() });
  return res.sequenceNumber;
}

export async function listings(assetType: string | null, prefetched?: HcsRecord[]) {
  const list = (await board(prefetched)).open.filter((l) => l.discoverable && (!assetType || l.assetType === assetType));
  return { decimals: 6, listings: list };
}

export async function matches(finder?: string, prefetched?: HcsRecord[]) {
  if (finder && !/^0x[0-9a-fA-F]{40}$/.test(finder)) throw new EngineError("finder must be an EVM address");
  const rings = matchListings((await board(prefetched)).open.filter((l) => l.discoverable));
  return { decimals: 6, matches: rings.map((ring) => ({ size: ring.length, listings: ring.map((l) => l.id), legs: legsOf(ring, finder) })) };
}

export async function dealList() {
  const window = disputeWindow();
  return { decimals: 6, disputeWindow: window, deals: (await board()).deals.map((d) => ({ ...d, waitingFor: notReady(d, now(), window) })) };
}

export async function addListing(raw: Record<string, unknown>) {
  const { signature, ...listing } = parseListing(raw, now());
  if (!(await signedBySeller({ ...listing, signature }))) throw new EngineError(`signature must be the seller's personal_sign of ${signingText(listing)}`, 401);
  // Members only: each entry costs x407 an HCS message.
  if (!(await member(listing.seller as Address))) throw new EngineError("Only circle members can list", 403);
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
  const finder = raw.finder === undefined ? undefined : hex(raw.finder, 20, "finder");
  const { open: list, deals } = await board();
  if (deals.some((d) => d.id === id)) throw new EngineError("Listing is already accepted", 409);
  const listing = list.find((l) => l.id === id);
  if (!listing) throw new EngineError("Unknown or expired listing", 404);
  if (listing.seller.toLowerCase() === buyer.toLowerCase()) throw new EngineError("The seller cannot accept its own listing");
  const text = acceptText(id, buyer, finder);
  if (!(await signedBy(buyer, text, signature))) throw new EngineError(`signature must be the buyer's personal_sign of ${text}`, 401);
  if (finder) {
    if (!listing.discoverable) throw new EngineError("This listing did not opt in to being matched by others", 409);
    if ([buyer, listing.seller].some((p) => p.toLowerCase() === finder.toLowerCase())) throw new EngineError("The finder cannot be a party of the sale");
    if (!(await member(finder as Address))) throw new EngineError("The finder must be a circle member", 403);
  }
  if (!(await member(buyer as Address))) throw new EngineError("Only circle members can accept", 403);
  const sequenceNumber = await publish({ kind: "accept", deal: id, buyer, signature, ...(finder && { finder }) });
  // Another instance may have written first; HCS order decides.
  const winner = (await board()).deals.find((d) => d.id === id);
  if (winner && winner.buyer.toLowerCase() !== buyer.toLowerCase()) throw new EngineError("Listing is already accepted", 409);
  const next =
    listing.assetClass === "A"
      ? "Seller locks the asset in the escrow for this buyer at the price; buyer then signs vouchers that raise its debt to the seller by the price."
      : listing.assetClass === "E"
        ? "Parties sign the bundle: the obligation enters the clearing ledger as vouchers."
        : "Seller delivers and signs delivered; buyer confirms or disputes; the vouchers are registered by a bundle afterwards.";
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

const text = (v: unknown, max: number, name: string) => {
  if (typeof v !== "string" || !v || v.length > max) throw new EngineError(`${name} must be a string of 1 to ${max} characters`);
  return v;
};

const openListing = async (id: string) => {
  const state = await board();
  if (state.deals.some((d) => d.id === id)) throw new EngineError("Listing is already accepted", 409);
  const listing = state.open.find((l) => l.id === id);
  if (!listing) throw new EngineError("Unknown or expired listing", 404);
  return { ...state, listing };
};

export async function counterList(id: string) {
  const { counters } = await board();
  return { decimals: 6, offers: counters.filter((c) => c.deal === id && c.expiresAt > now()).map((c) => ({ id: counterId(c), ...c })) };
}

export async function addCounter(id: string, raw: Record<string, unknown>) {
  const buyer = hex(raw.buyer, 20, "buyer");
  const signature = hex(raw.signature, 65, "signature");
  const value = text(raw.value, 15, "value");
  const amount = text(raw.amount, 15, "amount");
  if (!/^[1-9]\d*$/.test(value) || !/^[1-9]\d*$/.test(amount)) throw new EngineError("value and amount must be positive integers as strings");
  const schedule = text(raw.schedule, 80, "schedule");
  const expiresAt = raw.expiresAt;
  if (typeof expiresAt !== "number" || !Number.isInteger(expiresAt) || expiresAt <= now() || expiresAt > now() + 30 * 86_400) throw new EngineError("expiresAt must be within the next 30 days");
  const { listing } = await openListing(id);
  if (listing.seller.toLowerCase() === buyer.toLowerCase()) throw new EngineError("The seller cannot counter its own listing");
  const counter = { deal: id, buyer, value, amount, schedule, expiresAt };
  if (!(await signedBy(buyer, counterText(counter), signature))) throw new EngineError(`signature must be the buyer's personal_sign of ${counterText(counter)}`, 401);
  if (!(await member(buyer as Address))) throw new EngineError("Only circle members can make offers", 403);
  return { id: counterId(counter), sequenceNumber: await publish({ kind: "counter", ...counter, signature }) };
}

export async function agreeCounter(id: string, raw: Record<string, unknown>) {
  const offer = hex(raw.offer, 32, "offer");
  const signature = hex(raw.signature, 65, "signature");
  const { listing, counters } = await openListing(id);
  const counter = counters.find((c) => c.deal === id && counterId(c) === offer);
  if (!counter || counter.expiresAt <= now()) throw new EngineError("Unknown or expired offer", 404);
  if (!(await signedBy(listing.seller, agreeText(offer), signature))) throw new EngineError(`signature must be the seller's personal_sign of ${agreeText(offer)}`, 401);
  return { deal: id, sequenceNumber: await publish({ kind: "agree", deal: id, counter: offer, signature }) };
}

const offChainDeal = async (id: string) => {
  const deal = (await board()).deals.find((d) => d.id === id);
  if (!deal) throw new EngineError("Unknown deal", 404);
  if (!offChain(deal)) throw new EngineError(`Class ${deal.assetClass} has no off-chain delivery step`, 409);
  if (deal.bundle || deal.handedOver) throw new EngineError("Deal is already settled or confirmed", 409);
  return deal;
};

export async function markDelivered(id: string, raw: Record<string, unknown>) {
  const evidence = text(raw.evidence, 200, "evidence");
  const signature = hex(raw.signature, 65, "signature");
  const deal = await offChainDeal(id);
  if (deal.deliveredAt !== undefined) throw new EngineError("Deal is already marked delivered", 409);
  const message = deliveredText(id, evidence);
  if (!(await signedBy(deal.seller, message, signature))) throw new EngineError(`signature must be the seller's personal_sign of ${message}`, 401);
  return { deal: id, sequenceNumber: await publish({ kind: "delivered", deal: id, evidence, signature }), disputeUntil: now() + disputeWindow() };
}

export async function verdict(kind: Verdict["kind"], id: string, raw: Record<string, unknown>) {
  const signature = hex(raw.signature, 65, "signature");
  const deal = await offChainDeal(id);
  if (deal.deliveredAt === undefined) throw new EngineError("The seller has not marked it delivered", 409);
  if (kind === "dispute" && (deal.disputed || now() >= deal.deliveredAt + disputeWindow())) throw new EngineError("Already disputed, or the dispute window has passed", 409);
  if (!(await signedBy(deal.buyer, verdictText(kind, id), signature))) throw new EngineError(`signature must be the buyer's personal_sign of ${verdictText(kind, id)}`, 401);
  return { deal: id, sequenceNumber: await publish({ kind, deal: id, signature }) };
}
