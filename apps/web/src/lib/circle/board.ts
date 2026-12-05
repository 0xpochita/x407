// Server-only: listings on HCS (type "offer", reason = signed listing as JSON).
import type { Address } from "viem";
import { getAdapters } from "../data/adapters";
import { EngineError } from "../data/engine";
import { legsOf, listingId, matchListings, open, parseListing, signedBySeller, signingText, type Signed } from "./listings";
import { currentEpoch, isMember } from "./read";

const now = () => Math.floor(Date.now() / 1000);

async function all(): Promise<Signed[]> {
  const records = await getAdapters().hcs.read();
  const out: Signed[] = [];
  for (const r of records) {
    if (r.type !== "offer" || !r.reason) continue;
    try {
      out.push(JSON.parse(r.reason) as Signed);
    } catch {
      // not a listing
    }
  }
  return open(out, now());
}

export async function listings(assetType: string | null) {
  const list = (await all()).filter((l) => l.discoverable && (!assetType || l.assetType === assetType));
  return { decimals: 6, listings: list };
}

export async function matches() {
  const rings = matchListings((await all()).filter((l) => l.discoverable));
  return { decimals: 6, matches: rings.map((ring) => ({ size: ring.length, listings: ring.map((l) => l.id), legs: legsOf(ring) })) };
}

export async function addListing(raw: Record<string, unknown>) {
  const { signature, ...listing } = parseListing(raw, now());
  if (!(await signedBySeller({ ...listing, signature }))) throw new EngineError(`signature must be the seller's personal_sign of ${signingText(listing)}`, 401);
  // Members only: each listing costs x407 an HCS message.
  if (!(await isMember(listing.seller as Address))) throw new EngineError("Only circle members can list", 403);
  const id = listingId(listing);
  if ((await all()).some((l) => l.id === id)) throw new EngineError("Listing already exists", 409);
  const res = await getAdapters().hcs.publish({ v: 1, type: "offer", stream: "internal-ledger", epoch: Math.max(1, await currentEpoch()), reason: JSON.stringify({ ...listing, id, signature }), ts: new Date().toISOString() });
  return { id, sequenceNumber: res.sequenceNumber };
}
