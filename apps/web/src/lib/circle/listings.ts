// Barter listings: signed by the seller, stored on HCS, matched two-party first and then as cycles. Pure functions.
import { keccak256, recoverMessageAddress, toBytes, type Hex } from "viem";
import { EngineError } from "../data/engine";

export const ASSET_CLASSES = ["A", "B", "C", "D"] as const;
export const PAYMENTS = ["barter", "credit", "both"] as const;
const MAX_TTL_SECONDS = 30 * 24 * 3600;
const MAX_CYCLE = 8;

export type Listing = {
  seller: string;
  offer: string; // what is offered, free text
  assetType: string; // tag of what is offered
  assetClass: (typeof ASSET_CLASSES)[number];
  want: string; // tag of the wanted assetType
  value: string; // asked value in token units (6 decimals)
  terms: string;
  expiresAt: number; // Unix seconds
  discountBps: number;
  acceptPayment: (typeof PAYMENTS)[number];
  discoverable: boolean;
  nonce: number;
};
export type Signed = Listing & { id: string; signature: string };

const FIELDS = ["seller", "offer", "assetType", "assetClass", "want", "value", "terms", "expiresAt", "discountBps", "acceptPayment", "discoverable", "nonce"] as const;

/** Fields in a fixed order, so signer and verifier hash the same bytes. */
export const canonical = (l: Listing) => JSON.stringify(Object.fromEntries(FIELDS.map((f) => [f, l[f]])));
export const listingId = (l: Listing) => keccak256(toBytes(canonical(l)));
/** The text the seller signs with personal_sign (EIP-191). */
export const signingText = (l: Listing) => `x407:listing:1:${listingId(l)}`;

const TAG = /^[a-z0-9][a-z0-9._-]{0,39}$/;

export function parseListing(raw: Record<string, unknown>, now: number): Listing & { signature: string } {
  const bad = (why: string) => new EngineError(why);
  const text = (name: string, max: number, min = 1) => {
    const v = raw[name];
    if (typeof v !== "string" || v.length < min || v.length > max) throw bad(`${name} must be a string of ${min} to ${max} characters`);
    return v;
  };
  const int = (name: string, min: number, max: number) => {
    const v = raw[name];
    if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max) throw bad(`${name} must be an integer from ${min} to ${max}`);
    return v;
  };
  const one = <T extends string>(name: string, list: readonly T[]) => {
    if (!list.includes(raw[name] as T)) throw bad(`${name} must be one of ${list.join(", ")}`);
    return raw[name] as T;
  };
  const tag = (name: string) => {
    const v = text(name, 40);
    if (!TAG.test(v)) throw bad(`${name} must be a tag of a-z, 0-9, dot, dash or underscore`);
    return v;
  };
  const seller = text("seller", 42);
  if (!/^0x[0-9a-fA-F]{40}$/.test(seller)) throw bad("seller must be an EVM address");
  const value = text("value", 15);
  if (!/^[1-9]\d*$/.test(value)) throw bad("value must be a positive integer in token units");
  if (typeof raw.discoverable !== "boolean") throw bad("discoverable must be true or false");
  return {
    seller,
    offer: text("offer", 80),
    assetType: tag("assetType"),
    assetClass: one("assetClass", ASSET_CLASSES),
    want: tag("want"),
    value,
    terms: text("terms", 120, 0),
    expiresAt: int("expiresAt", now + 1, now + MAX_TTL_SECONDS),
    discountBps: int("discountBps", 0, 5000),
    acceptPayment: one("acceptPayment", PAYMENTS),
    discoverable: raw.discoverable,
    nonce: int("nonce", 0, Number.MAX_SAFE_INTEGER),
    signature: text("signature", 132, 132),
  };
}

export async function signedBySeller(l: Listing & { signature: string }) {
  const signer = await recoverMessageAddress({ message: signingText(l), signature: l.signature as Hex }).catch(() => null);
  return signer?.toLowerCase() === l.seller.toLowerCase();
}

export const open = (list: Signed[], now: number) => [...new Map(list.filter((l) => l.expiresAt > now).map((l) => [l.id, l])).values()];

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/**
 * Rings where each listing wants what the next one offers. Two-party swaps come first, then longer cycles; a listing is
 * used once. Only listings that accept barter take part.
 */
export function matchListings(list: Signed[]) {
  const pool = list.filter((l) => l.acceptPayment !== "credit").sort((a, b) => a.expiresAt - b.expiresAt || a.id.localeCompare(b.id));
  const used = new Set<string>();
  const rings: Signed[][] = [];
  const find = (path: Signed[], length: number): Signed[] | null => {
    const last = path[path.length - 1]!;
    if (path.length === length) return last.want === path[0]!.assetType ? path : null;
    for (const next of pool) {
      if (used.has(next.id) || next.assetType !== last.want || path.some((p) => same(p.seller, next.seller))) continue;
      const found = find([...path, next], length);
      if (found) return found;
    }
    return null;
  };
  for (let length = 2; length <= MAX_CYCLE; length++)
    for (const start of pool) {
      if (used.has(start.id)) continue;
      const ring = find([start], length);
      if (!ring) continue;
      ring.forEach((l) => used.add(l.id));
      rings.push(ring);
    }
  return rings;
}

/** Quick barter preview: who would owe whom after the seller's discount. Each buyer pays the one whose offer it wants. */
export function legsOf(ring: Signed[]) {
  return ring.map((buyer, i) => {
    const seller = ring[(i + 1) % ring.length]!;
    const amount = (BigInt(seller.value) * BigInt(10_000 - seller.discountBps)) / BigInt(10_000);
    return { debtor: buyer.seller, creditor: seller.seller, listing: seller.id, amount: String(amount) };
  });
}
