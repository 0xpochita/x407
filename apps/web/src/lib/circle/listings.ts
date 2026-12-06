// Barter listings: signed by the seller, stored on HCS, matched two-party first and then as cycles. Pure functions.
import { classify } from "./asset-catalog";
import { keccak256, recoverMessageAddress, toBytes, type Hex } from "viem";
import { EngineError } from "../data/engine";

/**
 * Delivery classes: A native escrow, B restricted revocable access, C single secret via a broker, D own service over
 * x402, E obligation or invoice entered in the clearing ledger. X (not deliverable or not allowed) is refused.
 */
export const ASSET_CLASSES = ["A", "B", "C", "D", "E"] as const;
export const MAX_SEARCH_SHARE_BPS = 500;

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
  cashbackBps?: number; // paid back to the buyer by the seller
  searchShareBps?: number; // part of the discount that goes to whoever found the match
  keyCommitment?: Hex; // keccak256(decryptionKey) for encrypted code or sealed file/license delivery
  ciphertextHash?: Hex; // keccak256(ciphertext) of the encrypted payload
  fileRoot?: Hex; // Merkle root (0x00 leaf / 0x01 node prefix) of a delivered file/license
  fileSize?: number; // signed byte length of the delivered file/license
  chunkSize?: number; // Merkle chunk size in bytes (default 1024)
};
export type Signed = Listing & { id: string; signature: string };

const FIELDS = ["seller", "offer", "assetType", "assetClass", "want", "value", "terms", "expiresAt", "discountBps", "acceptPayment", "discoverable", "nonce"] as const;
// Signed only when present, so listings without them keep the same id.
const OPTIONAL = ["cashbackBps", "searchShareBps", "keyCommitment", "ciphertextHash", "fileRoot", "fileSize", "chunkSize"] as const;

/** Fields in a fixed order, so signer and verifier hash the same bytes. */
export const canonical = (l: Listing) => JSON.stringify(Object.fromEntries([...FIELDS, ...OPTIONAL.filter((f) => l[f] !== undefined)].map((f) => [f, l[f]])));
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
  const assetType = tag("assetType");
  // Catalogued types fix their class and refused ones are class X; a free tag picks its own class.
  const kind = classify(assetType, typeof raw.assetClass === "string" ? raw.assetClass : undefined);
  if (!kind.ok) throw bad(`${assetType}: ${kind.reason}`);
  const assetClass = one("assetClass", ASSET_CLASSES);
  const discountBps = int("discountBps", 0, 5000);
  const hex32 = (name: string) => {
    const v = raw[name];
    if (typeof v !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(v)) throw bad(`${name} must be a 32-byte hex string`);
    return v.toLowerCase() as Hex;
  };
  const extra: Pick<Listing, "cashbackBps" | "searchShareBps" | "keyCommitment" | "ciphertextHash" | "fileRoot" | "fileSize" | "chunkSize"> = {};
  if (raw.cashbackBps !== undefined) extra.cashbackBps = int("cashbackBps", 0, 5000);
  // The finder is paid out of the discount, never on top of it.
  if (raw.searchShareBps !== undefined) extra.searchShareBps = int("searchShareBps", 0, Math.min(MAX_SEARCH_SHARE_BPS, discountBps));
  if (raw.keyCommitment !== undefined) extra.keyCommitment = hex32("keyCommitment");
  if (raw.ciphertextHash !== undefined) extra.ciphertextHash = hex32("ciphertextHash");
  if (raw.fileRoot !== undefined || raw.fileSize !== undefined) {
    if (raw.fileRoot === undefined || raw.fileSize === undefined) throw bad("fileRoot and fileSize must both be provided together");
    extra.fileRoot = hex32("fileRoot");
    extra.fileSize = int("fileSize", 0, Number.MAX_SAFE_INTEGER);
  }
  if (raw.chunkSize !== undefined) {
    if (extra.fileRoot === undefined) throw bad("chunkSize requires fileRoot and fileSize");
    extra.chunkSize = int("chunkSize", 1, 1_048_576);
  }
  return {
    seller,
    offer: text("offer", 80),
    assetType,
    assetClass,
    want: tag("want"),
    value,
    terms: text("terms", 120, 0),
    expiresAt: int("expiresAt", now + 1, now + MAX_TTL_SECONDS),
    discountBps,
    ...extra,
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

export type Leg = { debtor: string; creditor: string; amount: string };

const part = (value: string, bps: number) => (BigInt(value) * BigInt(bps)) / BigInt(10_000);

/** Amounts of legs between the same two accounts are added up; empty legs are dropped. */
export function mergeLegs(legs: Leg[]): Leg[] {
  const out = new Map<string, Leg>();
  for (const l of legs) {
    const k = `${l.debtor}|${l.creditor}`.toLowerCase();
    out.set(k, { ...l, amount: String(BigInt(out.get(k)?.amount ?? 0) + BigInt(l.amount)) });
  }
  return [...out.values()].filter((l) => l.amount !== "0");
}

/**
 * Quick barter for one sale. The seller gives `discountBps`. With a finder, part of that discount (searchShareBps,
 * capped) goes to the finder instead of the buyer. Cashback is a leg from the seller back to the buyer. Only listings
 * that are discoverable pay a finder.
 */
export function saleLegs(listing: Signed, price: string, buyer: string, finder?: string, maxShareBps = MAX_SEARCH_SHARE_BPS): Leg[] {
  const outsider = !!finder && !same(finder, buyer) && !same(finder, listing.seller);
  const shareBps = outsider && listing.discoverable ? Math.min(listing.searchShareBps ?? 0, listing.discountBps, maxShareBps) : 0;
  const share = part(listing.value, shareBps);
  const cashback = part(price, listing.cashbackBps ?? 0);
  return mergeLegs([
    { debtor: buyer, creditor: listing.seller, amount: String(BigInt(price) + share) },
    ...(share ? [{ debtor: listing.seller, creditor: finder!, amount: String(share) }] : []),
    { debtor: listing.seller, creditor: buyer, amount: String(cashback) },
  ]);
}

export const priceOf = (l: Listing) => String(BigInt(l.value) - part(l.value, l.discountBps));

/** Preview of a ring: each listing's owner buys what the next one offers. */
export function legsOf(ring: Signed[], finder?: string) {
  return mergeLegs(ring.flatMap((buyer, i) => {
    const sale = ring[(i + 1) % ring.length]!;
    return saleLegs(sale, priceOf(sale), buyer.seller, finder);
  }));
}
