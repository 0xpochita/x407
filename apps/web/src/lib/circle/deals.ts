// Deals: a listing the buyer accepted, or a signed counter-offer the seller agreed to. Off-chain delivery (classes B, C
// and D): the seller signs "delivered", the buyer confirms or disputes inside a window. Vouchers for such a deal are
// only registered after a confirmation, or once the window passes without a dispute. The server enforces that gate.
import { keccak256, recoverMessageAddress, toBytes, type Hex } from "viem";
import type { SealedKeyEnvelope } from "./digital-delivery";
import { priceOf, type Signed } from "./listings";

export type Accept = { kind: "accept"; deal: string; buyer: string; signature: string; finder?: string; buyerSealPub?: string };
/** `value` is the total price offered, `amount` the quantity, `schedule` when it is delivered. */
export type Counter = { kind: "counter"; deal: string; buyer: string; value: string; amount: string; schedule: string; expiresAt: number; signature: string; buyerSealPub?: string };
export type Agree = { kind: "agree"; deal: string; counter: string; signature: string };
export type Delivered = { kind: "delivered"; deal: string; evidence: string; signature: string; sealedKey?: SealedKeyEnvelope; ciphertextHash?: string };
export type Verdict = { kind: "confirm" | "dispute"; deal: string; signature: string; reason?: string; cheatingProved?: boolean; chunkIndex?: number };
export type KeyReleased = { kind: "key-released"; deal: string; ciphertextHash: string; keyCommitment: string; voucherHash: string };
export type CodeVault = {
  kind: "code-vault";
  deal: string;
  ciphertext: string;
  iv: string;
  tag: string;
  wrappedKey?: { ciphertext: string; iv: string; tag: string };
};
export type Takedown = { kind: "takedown"; deal: string; signature: string };
export type Bundled = { kind: "bundle"; deals: string[]; termsHash: string; txHash: string };
export type Handover = { kind: "handover"; deal: string; evidence: string; sellerSignature: string; buyerSignature: string };

export const acceptText = (listingId: string, buyer: string, finder?: string, buyerSealPub?: string) =>
  `x407:accept:1:${listingId}:${buyer.toLowerCase()}${finder ? `:finder:${finder.toLowerCase()}` : ""}${buyerSealPub ? `:seal:${buyerSealPub.toLowerCase()}` : ""}`;
type Terms = Pick<Counter, "deal" | "buyer" | "value" | "amount" | "schedule" | "expiresAt" | "buyerSealPub">;
export const counterId = (c: Terms) =>
  keccak256(
    toBytes(
      JSON.stringify(
        c.buyerSealPub
          ? [c.deal, c.buyer.toLowerCase(), c.value, c.amount, c.schedule, c.expiresAt, c.buyerSealPub.toLowerCase()]
          : [c.deal, c.buyer.toLowerCase(), c.value, c.amount, c.schedule, c.expiresAt],
      ),
    ),
  );
export const counterText = (c: Terms) => `x407:counter:1:${counterId(c)}`;
export const agreeText = (counter: string) => `x407:agree:1:${counter}`;
export const deliveredText = (dealId: string, evidence: string, sealedKey?: SealedKeyEnvelope, ciphertextHash?: string) =>
  sealedKey || ciphertextHash
    ? `x407:delivered:1:${dealId}:${keccak256(toBytes(JSON.stringify({ evidence, ...(sealedKey && { sealedKey }), ...(ciphertextHash && { ciphertextHash }) })))}`
    : `x407:delivered:1:${dealId}:${keccak256(toBytes(evidence))}`;
export const verdictText = (kind: Verdict["kind"], dealId: string) => `x407:${kind}:1:${dealId}`;
export const takedownText = (listingId: string) => `x407:takedown:1:${listingId}`;
/** `evidence` describes what was handed over (for example a hash or a reference); only its hash is signed. */
export const handoverText = (dealId: string, evidence: string) => `x407:handover:1:${dealId}:${keccak256(toBytes(evidence))}`;

export async function signedBy(address: string, message: string, signature: string) {
  const signer = await recoverMessageAddress({ message, signature: signature as Hex }).catch(() => null);
  return signer?.toLowerCase() === address.toLowerCase();
}

export type Entry = (Accept | Counter | Agree | Delivered | Verdict | KeyReleased | CodeVault | Takedown | Handover | Bundled) & { at?: number }; // at: seconds, from the HCS record
export type Deal = {
  id: string; seller: string; buyer: string; assetClass: Signed["assetClass"]; assetType: string; price: string;
  finder?: string; amount?: string; schedule?: string;
  buyerSealPub?: string; ciphertextHash?: string; keyCommitment?: string; fileRoot?: string; fileSize?: number; chunkSize?: number;
  sealedKey?: SealedKeyEnvelope; keyReleasedAt?: number;
  handedOver: boolean; deliveredAt?: number; disputed: boolean; disputeReason?: string; cheatingProved?: boolean; refuted?: boolean;
  bundle?: { termsHash: string; txHash: string };
};

/** Replay listings and HCS entries into deals plus listing IDs taken down before any deal or key release. */
export function replayBoard(listings: Signed[], entries: Entry[]) {
  const byId = new Map(listings.map((l) => [l.id, l]));
  const deals = new Map<string, Deal>();
  const counters = new Map<string, Counter>();
  const takenDown = new Set<string>();
  const start = (l: Signed, buyer: string, price: string, more: Partial<Deal> = {}) =>
    deals.set(l.id, {
      id: l.id,
      seller: l.seller,
      buyer,
      assetClass: l.assetClass,
      assetType: l.assetType,
      price,
      ...(l.keyCommitment && { keyCommitment: l.keyCommitment }),
      ...(l.ciphertextHash && { ciphertextHash: l.ciphertextHash }),
      ...(l.fileRoot && { fileRoot: l.fileRoot }),
      ...(l.fileSize !== undefined && { fileSize: l.fileSize }),
      ...(l.chunkSize !== undefined && { chunkSize: l.chunkSize }),
      handedOver: false,
      disputed: false,
      ...more,
    });
  for (const e of entries) {
    if (e.kind === "bundle") {
      for (const id of e.deals) {
        const d = deals.get(id);
        if (d) d.bundle = { termsHash: e.termsHash, txHash: e.txHash };
      }
      continue;
    }
    if (e.kind === "counter") counters.set(counterId(e), e);
    const listing = byId.get(e.deal);
    if (!listing) continue;
    if (e.kind === "code-vault") continue;
    if (e.kind === "takedown") {
      // A takedown never cancels a deal or a code whose key was already released.
      if (!deals.has(e.deal)) takenDown.add(e.deal);
      continue;
    }
    const deal = deals.get(e.deal);
    if (!deal) {
      if (takenDown.has(e.deal)) continue;
      if (e.kind === "accept") start(listing, e.buyer, priceOf(listing), { ...(e.finder && { finder: e.finder }), ...(e.buyerSealPub && { buyerSealPub: e.buyerSealPub }) });
      if (e.kind === "agree") {
        const c = counters.get(e.counter);
        if (c && c.deal === e.deal && (e.at ?? 0) <= c.expiresAt) start(listing, c.buyer, c.value, { amount: c.amount, schedule: c.schedule, ...(c.buyerSealPub && { buyerSealPub: c.buyerSealPub }) });
      }
    } else if (e.kind === "delivered") {
      deal.deliveredAt ??= e.at ?? 0;
      if (e.sealedKey) deal.sealedKey = e.sealedKey;
      if (e.ciphertextHash) deal.ciphertextHash = e.ciphertextHash;
    } else if (e.kind === "key-released") {
      deal.keyReleasedAt ??= e.at ?? 0;
      deal.deliveredAt ??= e.at ?? 0;
      deal.ciphertextHash ??= e.ciphertextHash;
    } else if (e.kind === "dispute") {
      deal.disputed = true;
      if (e.reason) deal.disputeReason = e.reason;
      if (e.cheatingProved) deal.cheatingProved = true;
      if (e.reason === "code already used" || deal.keyReleasedAt !== undefined) deal.refuted = true;
    } else if (e.kind === "confirm" || e.kind === "handover") {
      if (!deal.cheatingProved && !deal.refuted) Object.assign(deal, { handedOver: true, disputed: false });
    }
  }
  return { deals: [...deals.values()], takenDown };
}

/** One deal per listing, id = listing id. `entries` are in HCS order, so the first accept or agreement wins. */
export const dealsFrom = (listings: Signed[], entries: Entry[]) => replayBoard(listings, entries).deals;

export const offChain = (d: Pick<Deal, "assetClass">) => d.assetClass === "B" || d.assetClass === "C" || d.assetClass === "D";

/** Why the deal's vouchers cannot be registered yet, or null when they can. */
export function notReady(d: Deal, now: number, window: number): string | null {
  if (d.bundle) return "already bundled";
  if (!offChain(d) || d.handedOver) return null;
  if (d.disputed) return "disputed by the buyer";
  if (d.deliveredAt === undefined) return "the seller has not marked it delivered";
  return now < d.deliveredAt + window ? `waiting for the buyer to confirm until ${d.deliveredAt + window}` : null;
}
