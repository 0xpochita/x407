// Server-only: listings, accepts and handovers on HCS (type "offer", reason = the signed entry as JSON).
import { checkCircleVoucher, verifyVoucher, type Voucher } from "@x407/sdk/barter";
import { isAddress, keccak256, toBytes, type Address, type Hex } from "viem";
import { dataMode, getAdapters } from "../data/adapters";
import { circleAddress, publicClient, unwrapVoucherPayload } from "../data/barter-x402";
import type { HcsRecord } from "../data/contracts";
import { EngineError } from "../data/engine";
import { circleAbi } from "./abi";
import {
  acceptText, agreeText, counterId, counterText, deliveredText, handoverText, notReady, offChain, replayBoard, signedBy, takedownText, verdictText,
  type CodeVault, type Counter, type Deal, type Entry, type Verdict,
} from "./deals";
import {
  decryptPayload, encryptPayload, keyCommitment, verifyFileCheatingProof,
  type CheatingProofInput, type MerkleStep, type SealedKeyEnvelope,
} from "./digital-delivery";
import { legsOf, listingId, matchListings, open, parseListing, signedBySeller, signingText, type Signed } from "./listings";
import { currentEpoch, isMember } from "./read";

const now = () => Math.floor(Date.now() / 1000);
// Mock mode uses the in-memory HCS stub without requiring a deployed circle contract.
const live = () => dataMode() === "live";
const member = (address: Address) => (live() ? isMember(address) : Promise.resolve(true));
const MOCK_CIRCLE = "0x0000000000000000000000000000000000000407" as Address;

type StoredPayload = {
  ciphertext: Hex;
  iv: Hex;
  tag: Hex;
  ciphertextHash: Hex;
  key?: Hex;
  keyCommitment?: Hex;
  seller: string;
  codeFingerprint?: Hex;
};

// Server-side private store for encrypted codes/files and seller decryption keys (never placed in plaintext on HCS).
const deliveryVault = new Map<string, StoredPayload>();
const usedCodeFingerprints = new Set<string>();
const inFlightListingLocks = new Set<string>();
const inFlightDisputes = new Set<string>();

function serverVaultKey(): Hex | null {
  const secret = process.env.X407_CODE_VAULT_KEY || process.env.X407_RELAYER_PRIVATE_KEY || process.env.HEDERA_PRIVATE_KEY || process.env.OPERATOR_TOKEN;
  return secret ? keccak256(toBytes(`x407:code-vault:1:${secret}`)) : null;
}

async function persistCodeVaultToHcs(id: string, entry: Pick<StoredPayload, "ciphertext" | "iv" | "tag" | "key">) {
  const vKey = serverVaultKey();
  if (!live() || !vKey) return;
  let wrappedKey: CodeVault["wrappedKey"];
  if (entry.key) {
    const w = encryptPayload(toBytes(entry.key), vKey);
    wrappedKey = { ciphertext: w.ciphertext, iv: w.iv, tag: w.tag };
  }
  const msg: CodeVault = {
    kind: "code-vault",
    deal: id,
    ciphertext: entry.ciphertext,
    iv: entry.iv,
    tag: entry.tag,
    ...(wrappedKey && { wrappedKey }),
  };
  if (Buffer.byteLength(JSON.stringify(msg), "utf8") <= 820) {
    await publish(msg);
  }
}

function loadCodeVaultFromEntries(entries: Entry[], id: string, seller: string, expectedKeyComm?: string): StoredPayload | undefined {
  const match = [...entries].reverse().find((e): e is CodeVault => e.kind === "code-vault" && e.deal === id);
  if (!match) return undefined;
  let key: Hex | undefined;
  const vKey = serverVaultKey();
  if (match.wrappedKey && vKey) {
    try {
      const rawKey = decryptPayload(
        { ciphertext: match.wrappedKey.ciphertext as Hex, iv: match.wrappedKey.iv as Hex, tag: match.wrappedKey.tag as Hex },
        vKey,
      );
      key = `0x${Buffer.from(rawKey).toString("hex")}` as Hex;
    } catch {
      key = undefined;
    }
  }
  return {
    ciphertext: match.ciphertext as Hex,
    iv: match.iv as Hex,
    tag: match.tag as Hex,
    ciphertextHash: keccak256(match.ciphertext as Hex).toLowerCase() as Hex,
    ...(key && { key }),
    ...(expectedKeyComm && { keyCommitment: expectedKeyComm as Hex }),
    seller,
  };
}

async function withLock<T>(locks: Set<string>, keys: string[], message: string, fn: () => Promise<T>): Promise<T> {
  for (const k of keys) if (locks.has(k)) throw new EngineError(message, 409);
  for (const k of keys) locks.add(k);
  try {
    return await fn();
  } finally {
    for (const k of keys) locks.delete(k);
  }
}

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
  const { deals, takenDown } = replayBoard(listings, entries);
  const taken = new Set(deals.map((d) => d.id));
  const counters = entries.filter((e): e is Counter & { at: number } => e.kind === "counter");
  return { all: listings, open: open(listings, now()).filter((l) => !taken.has(l.id) && !takenDown.has(l.id)), deals, counters, takenDown, entries };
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

export async function dealList(prefetched?: HcsRecord[]) {
  const window = disputeWindow();
  const state = await board(prefetched);
  const byId = new Map(state.all.map((l) => [l.id, l]));
  return {
    decimals: 6,
    disputeWindow: window,
    deals: state.deals.map((d) => ({ ...d, waitingFor: notReady(d, now(), window), listing: byId.get(d.id) })),
  };
}

const hex = (v: unknown, bytes: number, name: string) => {
  if (typeof v !== "string" || v.length !== 2 + bytes * 2 || !/^0x[0-9a-fA-F]+$/.test(v)) throw new EngineError(`${name} must be ${bytes} bytes of hex`);
  return v;
};

const hexVar = (v: unknown, name: string) => {
  if (typeof v !== "string" || v.length < 4 || v.length % 2 !== 0 || !/^0x[0-9a-fA-F]+$/.test(v)) throw new EngineError(`${name} must be non-empty hex bytes`);
  return v.toLowerCase() as Hex;
};

function parseEncryptedPayload(raw: unknown, name: string): { ciphertext: Hex; iv: Hex; tag: Hex; ciphertextHash: Hex } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new EngineError(`${name} must be an object`);
  const r = raw as Record<string, unknown>;
  const ciphertext = hexVar(r.ciphertext, `${name}.ciphertext`);
  const iv = hex(r.iv, 12, `${name}.iv`).toLowerCase() as Hex;
  const tag = hex(r.tag, 16, `${name}.tag`).toLowerCase() as Hex;
  return { ciphertext, iv, tag, ciphertextHash: keccak256(ciphertext).toLowerCase() as Hex };
}

function parseSealedKey(raw: unknown): SealedKeyEnvelope {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new EngineError("sealedKey must be an object");
  const r = raw as Record<string, unknown>;
  return {
    ephemeralPub: hex(r.ephemeralPub, 32, "sealedKey.ephemeralPub").toLowerCase() as Hex,
    iv: hex(r.iv, 12, "sealedKey.iv").toLowerCase() as Hex,
    tag: hex(r.tag, 16, "sealedKey.tag").toLowerCase() as Hex,
    ciphertext: hexVar(r.ciphertext, "sealedKey.ciphertext"),
  };
}

function assertCodeExclusive(
  state: { open: Signed[]; deals: Deal[] },
  opts: { id?: string; ciphertextHash?: string; keyCommitment?: string },
) {
  const cHash = opts.ciphertextHash?.toLowerCase();
  const kComm = opts.keyCommitment?.toLowerCase();
  if (cHash) {
    const openDup = state.open.find((l) => l.id !== opts.id && l.ciphertextHash?.toLowerCase() === cHash);
    if (openDup) throw new EngineError("This code is already listed", 409);
    const dealDup = state.deals.find(
      (d) =>
        d.id !== opts.id &&
        d.ciphertextHash?.toLowerCase() === cHash &&
        (d.keyReleasedAt !== undefined || d.refuted || d.disputed || d.handedOver || !!d.bundle),
    );
    if (dealDup) throw new EngineError("This code has already been sold or refuted", 409);
  }
  if (kComm) {
    const kDup = state.deals.find(
      (d) =>
        d.id !== opts.id &&
        d.keyCommitment?.toLowerCase() === kComm &&
        (d.keyReleasedAt !== undefined || d.refuted),
    );
    if (kDup) throw new EngineError("This key commitment has already been used for a sold or refuted code", 409);
  }
}

export async function addListing(raw: Record<string, unknown>) {
  const { signature, ...listing } = parseListing(raw, now());
  if (!(await signedBySeller({ ...listing, signature }))) throw new EngineError(`signature must be the seller's personal_sign of ${signingText(listing)}`, 401);
  // Members only: each entry costs x407 an HCS message.
  if (!(await member(listing.seller as Address))) throw new EngineError("Only circle members can list", 403);
  const id = listingId(listing);
  const lockKeys = [id, ...(listing.ciphertextHash ? [`code:${listing.ciphertextHash.toLowerCase()}`] : [])];

  return withLock(inFlightListingLocks, lockKeys, "Code listing operation in progress", async () => {
    const state = await board();
    if (state.all.some((l) => l.id === id)) throw new EngineError("Listing already exists", 409);
    assertCodeExclusive(state, { id, ciphertextHash: listing.ciphertextHash, keyCommitment: listing.keyCommitment });

    if (raw.encryptedCode !== undefined) {
      if (!listing.ciphertextHash) throw new EngineError("ciphertextHash must be signed when uploading encryptedCode");
      const enc = parseEncryptedPayload(raw.encryptedCode, "encryptedCode");
      if (enc.ciphertextHash !== listing.ciphertextHash.toLowerCase()) {
        throw new EngineError("encryptedCode does not match signed ciphertextHash");
      }
      let keyHex: Hex | undefined;
      let codeFingerprint: Hex | undefined;
      if (raw.key !== undefined) {
        if (!listing.keyCommitment) throw new EngineError("keyCommitment must be signed when providing key");
        keyHex = hex(raw.key, 32, "key").toLowerCase() as Hex;
        if (keyCommitment(keyHex).toLowerCase() !== listing.keyCommitment.toLowerCase()) {
          throw new EngineError("key does not match signed keyCommitment");
        }
        try {
          const plaintext = decryptPayload(enc, keyHex);
          codeFingerprint = keccak256(plaintext).toLowerCase() as Hex;
        } catch {
          throw new EngineError("encryptedCode cannot be decrypted with key");
        }
        if (usedCodeFingerprints.has(codeFingerprint)) {
          throw new EngineError("This code has already been sold or refuted", 409);
        }
      }
      const vaultEntry: StoredPayload = {
        ...enc,
        ...(keyHex && { key: keyHex }),
        ...(listing.keyCommitment && { keyCommitment: listing.keyCommitment }),
        ...(codeFingerprint && { codeFingerprint }),
        seller: listing.seller,
      };
      deliveryVault.set(id, vaultEntry);
      const seq = await publish({ ...listing, id, signature });
      await persistCodeVaultToHcs(id, vaultEntry);
      return { id, sequenceNumber: seq };
    }

    return { id, sequenceNumber: await publish({ ...listing, id, signature }) };
  });
}

export async function takedownListing(id: string, raw: Record<string, unknown>) {
  const signature = hex(raw.signature, 65, "signature");
  return withLock(inFlightListingLocks, [id], "Listing operation in progress", async () => {
    const state = await board();
    const listing = state.all.find((l) => l.id === id);
    if (!listing) throw new EngineError("Unknown listing", 404);
    const text = takedownText(id);
    if (!(await signedBy(listing.seller, text, signature))) throw new EngineError(`signature must be the seller's personal_sign of ${text}`, 401);
    const deal = state.deals.find((d) => d.id === id);
    if (deal?.keyReleasedAt !== undefined) throw new EngineError("Cannot take down a code whose key was already released", 409);
    if (deal) throw new EngineError("Listing is already accepted", 409);
    if (state.takenDown.has(id)) throw new EngineError("Listing is already taken down", 409);
    return { id, sequenceNumber: await publish({ kind: "takedown", deal: id, signature }) };
  });
}

export async function acceptListing(id: string, raw: Record<string, unknown>) {
  const buyer = hex(raw.buyer, 20, "buyer");
  const signature = hex(raw.signature, 65, "signature");
  const finder = raw.finder === undefined ? undefined : hex(raw.finder, 20, "finder");
  const buyerSealPub = raw.buyerSealPub === undefined ? undefined : hex(raw.buyerSealPub, 32, "buyerSealPub").toLowerCase();

  return withLock(inFlightListingLocks, [id], "Listing operation in progress", async () => {
    const state = await board();
    if (state.deals.some((d) => d.id === id)) throw new EngineError("Listing is already accepted", 409);
    const listing = state.open.find((l) => l.id === id);
    if (!listing) throw new EngineError("Unknown or expired listing", 404);
    assertCodeExclusive(state, { id, ciphertextHash: listing.ciphertextHash, keyCommitment: listing.keyCommitment });
    if (listing.seller.toLowerCase() === buyer.toLowerCase()) throw new EngineError("The seller cannot accept its own listing");
    const text = acceptText(id, buyer, finder, buyerSealPub);
    if (!(await signedBy(buyer, text, signature))) throw new EngineError(`signature must be the buyer's personal_sign of ${text}`, 401);
    if (finder) {
      if (!listing.discoverable) throw new EngineError("This listing did not opt in to being matched by others", 409);
      if ([buyer, listing.seller].some((p) => p.toLowerCase() === finder.toLowerCase())) throw new EngineError("The finder cannot be a party of the sale");
      if (!(await member(finder as Address))) throw new EngineError("The finder must be a circle member", 403);
    }
    if (!(await member(buyer as Address))) throw new EngineError("Only circle members can accept", 403);
    const sequenceNumber = await publish({
      kind: "accept",
      deal: id,
      buyer,
      signature,
      ...(finder && { finder }),
      ...(buyerSealPub && { buyerSealPub }),
    });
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
  });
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
  const buyerSealPub = raw.buyerSealPub === undefined ? undefined : hex(raw.buyerSealPub, 32, "buyerSealPub").toLowerCase();
  const { listing } = await openListing(id);
  if (listing.seller.toLowerCase() === buyer.toLowerCase()) throw new EngineError("The seller cannot counter its own listing");
  const counter = { deal: id, buyer, value, amount, schedule, expiresAt, ...(buyerSealPub && { buyerSealPub }) };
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

const offChainDeal = async (id: string, preloaded?: { deals: Deal[] }) => {
  const deal = (preloaded ?? (await board())).deals.find((d) => d.id === id);
  if (!deal) throw new EngineError("Unknown deal", 404);
  if (!offChain(deal)) throw new EngineError(`Class ${deal.assetClass} has no off-chain delivery step`, 409);
  if (deal.bundle || deal.handedOver) throw new EngineError("Deal is already settled or confirmed", 409);
  return deal;
};

export async function markDelivered(id: string, raw: Record<string, unknown>) {
  const evidence = text(raw.evidence, 200, "evidence");
  const signature = hex(raw.signature, 65, "signature");
  const sealedKey = raw.sealedKey === undefined ? undefined : parseSealedKey(raw.sealedKey);
  const rawCiphertextHash = raw.ciphertextHash === undefined ? undefined : hex(raw.ciphertextHash, 32, "ciphertextHash").toLowerCase();

  return withLock(inFlightListingLocks, [id], "Deal delivery in progress", async () => {
    const deal = await offChainDeal(id);
    if (deal.deliveredAt !== undefined) throw new EngineError("Deal is already marked delivered", 409);
    const message = deliveredText(id, evidence, sealedKey, rawCiphertextHash);
    if (!(await signedBy(deal.seller, message, signature))) throw new EngineError(`signature must be the seller's personal_sign of ${message}`, 401);

    const payloadInput = raw.encryptedFile ?? raw.encryptedCode;
    const expectedHash = rawCiphertextHash ?? deal.ciphertextHash?.toLowerCase();
    const existing = deliveryVault.get(id);
    let stored: StoredPayload | undefined = existing;
    if (payloadInput !== undefined) {
      const enc = parseEncryptedPayload(payloadInput, "encryptedPayload");
      if (expectedHash && enc.ciphertextHash !== expectedHash) {
        throw new EngineError("Delivered ciphertext does not match ciphertextHash");
      }
      const nextStored: StoredPayload = {
        ...existing,
        ...enc,
        seller: deal.seller,
        ...(deal.keyCommitment && { keyCommitment: deal.keyCommitment as Hex }),
      };
      stored = nextStored;
      deliveryVault.set(id, nextStored);
    }
    if (raw.key !== undefined) {
      if (!deal.keyCommitment) throw new EngineError("keyCommitment is not set on this listing");
      const keyHex = hex(raw.key, 32, "key").toLowerCase() as Hex;
      if (keyCommitment(keyHex).toLowerCase() !== deal.keyCommitment.toLowerCase()) {
        throw new EngineError("key does not match listing keyCommitment");
      }
      const nextStored: StoredPayload = stored
        ? { ...stored, key: keyHex, keyCommitment: deal.keyCommitment as Hex }
        : { ciphertext: "0x", iv: "0x", tag: "0x", ciphertextHash: (expectedHash ?? "0x") as Hex, key: keyHex, keyCommitment: deal.keyCommitment as Hex, seller: deal.seller };
      stored = nextStored;
      deliveryVault.set(id, nextStored);
    }

    const finalCiphertextHash = rawCiphertextHash ?? (payloadInput !== undefined ? stored?.ciphertextHash : undefined);
    const seq = await publish({
      kind: "delivered",
      deal: id,
      evidence,
      ...(sealedKey && { sealedKey }),
      ...(finalCiphertextHash && { ciphertextHash: finalCiphertextHash }),
      signature,
    });
    if (stored && stored.ciphertext !== "0x") {
      await persistCodeVaultToHcs(id, stored);
    }
    return {
      deal: id,
      sequenceNumber: seq,
      disputeUntil: now() + disputeWindow(),
    };
  });
}

export type ReleaseDeps = {
  verifyVoucher?: (p: { deal: Deal; payment: unknown }) => Promise<{ ok: true; voucherHash: Hex } | { ok: false; reason: string }>;
  token?: () => Promise<Address>;
};

function parseMockVoucher(payment: unknown, expectedBuyer: string, expectedSeller: string, minAmount: string) {
  const unwrapped = unwrapVoucherPayload(payment);
  if (!unwrapped || typeof unwrapped !== "object" || Array.isArray(unwrapped)) return null;
  const obj = unwrapped as Record<string, unknown>;
  const circle = typeof obj.circle === "string" ? obj.circle : MOCK_CIRCLE;
  const sig = typeof obj.signature === "string" && /^0x[0-9a-fA-F]{130}$/.test(obj.signature) ? (obj.signature as Hex) : null;
  const v = obj.voucher as Record<string, unknown> | undefined;
  if (!sig || !v || typeof v !== "object") return null;
  try {
    const voucher: Voucher = {
      epoch: BigInt(String(v.epoch)),
      debtor: String(v.debtor) as Address,
      creditor: String(v.creditor) as Address,
      cumulative: BigInt(String(v.cumulative)),
      nonce: BigInt(String(v.nonce)),
    };
    if (voucher.debtor.toLowerCase() !== expectedBuyer.toLowerCase() || voucher.creditor.toLowerCase() !== expectedSeller.toLowerCase()) return null;
    if (voucher.cumulative < BigInt(minAmount) || voucher.nonce < BigInt(1)) return null;
    return { circle: circle as Address, voucher, signature: sig };
  } catch {
    return null;
  }
}

export async function releaseCodeKey(id: string, raw: Record<string, unknown>, deps: ReleaseDeps = {}) {
  const preState = await board();
  const preDeal = preState.deals.find((d) => d.id === id);
  if (!preDeal) throw new EngineError("Unknown deal", 404);
  if (preDeal.disputed || preDeal.refuted) throw new EngineError("Deal is already disputed or refuted", 409);
  if (!preDeal.ciphertextHash || !preDeal.keyCommitment) {
    throw new EngineError("Listing has no encrypted code commitment", 409);
  }

  const payment = raw.paymentPayload ?? raw;
  let voucherHash: Hex;
  // STATUS B-LIVE-CODE: DIPERBAIKI 2026-12-06 | unit LOLOS (marketplace.test.ts) | E2E BELUM
  if (deps.verifyVoucher) {
    const res = await deps.verifyVoucher({ deal: preDeal, payment });
    if (!res.ok) throw new EngineError(res.reason || "Invalid voucher", 402);
    voucherHash = res.voucherHash;
  } else if (live()) {
    const circle = circleAddress();
    const envToken = process.env.X407_TOKEN_ADDRESS;
    const token = deps.token
      ? await deps.token()
      : envToken && isAddress(envToken)
        ? envToken
        : await publicClient().readContract({ address: circle, abi: circleAbi, functionName: "token" });
    const res = await checkCircleVoucher(publicClient(), unwrapVoucherPayload(payment), {
      circle,
      seller: preDeal.seller as Address,
      token,
      amount: preDeal.price,
    });
    if (!res.ok) throw new EngineError(res.reason, 402);
    voucherHash = keccak256(toBytes(JSON.stringify({ circle: res.circle, epoch: String(res.voucher.epoch), debtor: res.voucher.debtor, creditor: res.voucher.creditor, cumulative: String(res.voucher.cumulative), nonce: String(res.voucher.nonce) })));
  } else {
    const parsed = parseMockVoucher(payment, preDeal.buyer, preDeal.seller, preDeal.price);
    if (!parsed) throw new EngineError("Invalid or insufficient voucher", 402);
    const valid = await verifyVoucher(parsed.circle, parsed.voucher, parsed.signature);
    if (!valid) throw new EngineError("Invalid voucher signature", 402);
    voucherHash = keccak256(toBytes(JSON.stringify({ circle: parsed.circle, epoch: String(parsed.voucher.epoch), debtor: parsed.voucher.debtor, creditor: parsed.voucher.creditor, cumulative: String(parsed.voucher.cumulative), nonce: String(parsed.voucher.nonce) })));
  }

  const lockKeys = [id, `code:${preDeal.ciphertextHash.toLowerCase()}`];
  return withLock(inFlightListingLocks, lockKeys, "Code release in progress", async () => {
    const state = await board();
    const deal = state.deals.find((d) => d.id === id);
    if (!deal) throw new EngineError("Unknown deal", 404);
    if (deal.disputed || deal.refuted) throw new EngineError("Deal is already disputed or refuted", 409);
    if (state.takenDown.has(id)) throw new EngineError("Listing was taken down before key release", 409);
    assertCodeExclusive(state, { id, ciphertextHash: deal.ciphertextHash, keyCommitment: deal.keyCommitment });

    // Check that the ciphertext exists and matches the listing commitment before releasing the key.
    const stored = deliveryVault.get(id) ?? loadCodeVaultFromEntries(state.entries, id, deal.seller, deal.keyCommitment);
    if (!stored || stored.ciphertext === "0x" || keccak256(stored.ciphertext).toLowerCase() !== deal.ciphertextHash!.toLowerCase()) {
      throw new EngineError("Encrypted code ciphertext is missing or does not match listing commitment", 409);
    }
    if (!stored.key || keyCommitment(stored.key).toLowerCase() !== deal.keyCommitment!.toLowerCase()) {
      throw new EngineError("Decryption key is missing or does not match key commitment", 409);
    }

    let plaintext: Uint8Array;
    try {
      plaintext = decryptPayload(stored, stored.key);
    } catch {
      throw new EngineError("Encrypted code cannot be decrypted with committed key", 409);
    }
    const fingerprint = keccak256(plaintext).toLowerCase() as Hex;
    if (deal.keyReleasedAt === undefined && usedCodeFingerprints.has(fingerprint)) {
      throw new EngineError("This code has already been sold or refuted", 409);
    }
    usedCodeFingerprints.add(fingerprint);
    stored.codeFingerprint = fingerprint;

    const sequenceNumber =
      deal.keyReleasedAt === undefined
        ? await publish({
            kind: "key-released",
            deal: id,
            ciphertextHash: deal.ciphertextHash,
            keyCommitment: deal.keyCommitment,
            voucherHash,
          })
        : undefined;

    return {
      deal: id,
      key: stored.key,
      ciphertext: stored.ciphertext,
      iv: stored.iv,
      tag: stored.tag,
      ciphertextHash: deal.ciphertextHash,
      keyCommitment: deal.keyCommitment,
      disputeUntil: (deal.keyReleasedAt ?? now()) + disputeWindow(),
      ...(sequenceNumber !== undefined && { sequenceNumber }),
    };
  });
}

function parseCheatingProof(raw: unknown): CheatingProofInput {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new EngineError("proof must be an object");
  const p = raw as Record<string, unknown>;
  const buyerSealPriv = hex(p.buyerSealPriv, 32, "proof.buyerSealPriv").toLowerCase() as Hex;
  if (p.kind === "key-mismatch") return { kind: "key-mismatch", buyerSealPriv };
  if (p.kind !== "merkle-mismatch") throw new EngineError("proof.kind must be key-mismatch or merkle-mismatch");
  if (typeof p.chunkIndex !== "number" || !Number.isInteger(p.chunkIndex) || p.chunkIndex < 0) throw new EngineError("proof.chunkIndex must be a non-negative integer");
  if (!Array.isArray(p.merkleProof)) throw new EngineError("proof.merkleProof must be an array");
  const merkleProof: MerkleStep[] = p.merkleProof.map((s, i) => {
    if (!s || typeof s !== "object" || Array.isArray(s)) throw new EngineError(`proof.merkleProof[${i}] invalid`);
    const step = s as Record<string, unknown>;
    if (step.side !== "left" && step.side !== "right") throw new EngineError(`proof.merkleProof[${i}].side invalid`);
    return { sibling: hex(step.sibling, 32, `proof.merkleProof[${i}].sibling`).toLowerCase() as Hex, side: step.side };
  });
  const chunk = p.chunk === undefined ? undefined : hexVar(p.chunk, "proof.chunk");
  const encryptedPayload = p.encryptedPayload === undefined ? undefined : parseEncryptedPayload(p.encryptedPayload, "proof.encryptedPayload");
  return { kind: "merkle-mismatch", buyerSealPriv, chunkIndex: p.chunkIndex, merkleProof, ...(chunk && { chunk }), ...(encryptedPayload && { encryptedPayload }) };
}

export async function verdict(kind: Verdict["kind"], id: string, raw: Record<string, unknown>) {
  const signature = hex(raw.signature, 65, "signature");
  const reason = raw.reason === undefined ? undefined : text(raw.reason, 120, "reason");

  if (kind === "confirm") {
    const deal = await offChainDeal(id);
    if (deal.deliveredAt === undefined) throw new EngineError("The seller has not marked it delivered", 409);
    if (deal.cheatingProved || deal.refuted) throw new EngineError("Cannot confirm a deal with proven cheating or a refuted code", 409);
    if (!(await signedBy(deal.buyer, verdictText(kind, id), signature))) throw new EngineError(`signature must be the buyer's personal_sign of ${verdictText(kind, id)}`, 401);
    return { deal: id, sequenceNumber: await publish({ kind, deal: id, signature }) };
  }

  // Acquire the per-deal refute/dispute lock synchronously before any await so parallel refutes cannot both pass.
  if (inFlightDisputes.has(id)) throw new EngineError("Dispute already in progress", 409);
  inFlightDisputes.add(id);
  let lockedCodeKey: string | undefined;
  try {
    const state = await board();
    const deal = await offChainDeal(id, state);
    if (deal.ciphertextHash) {
      lockedCodeKey = `code:${deal.ciphertextHash.toLowerCase()}`;
      if (inFlightDisputes.has(lockedCodeKey)) throw new EngineError("Refute for this code is already in progress", 409);
      inFlightDisputes.add(lockedCodeKey);
      const alreadyRefuted = state.deals.some(
        (d) => d.id !== id && d.ciphertextHash?.toLowerCase() === deal.ciphertextHash!.toLowerCase() && (d.refuted || d.disputed),
      );
      if (alreadyRefuted) throw new EngineError("This code has already been refuted", 409);
    }

    if (deal.deliveredAt === undefined) throw new EngineError("The seller has not marked it delivered", 409);
    if (deal.disputed || now() >= deal.deliveredAt + disputeWindow()) throw new EngineError("Already disputed, or the dispute window has passed", 409);
    if (!(await signedBy(deal.buyer, verdictText("dispute", id), signature))) throw new EngineError(`signature must be the buyer's personal_sign of ${verdictText("dispute", id)}`, 401);

    if (raw.proof !== undefined) {
      if (!deal.buyerSealPub || !deal.sealedKey || !deal.keyCommitment) {
        throw new EngineError("Deal does not use sealed-key delivery", 409);
      }
      const proof = parseCheatingProof(raw.proof);
      const res = verifyFileCheatingProof({
        buyerSealPub: deal.buyerSealPub as Hex,
        sealedKey: deal.sealedKey,
        expectedKeyCommitment: deal.keyCommitment as Hex,
        fileRoot: deal.fileRoot as Hex | undefined,
        fileSize: deal.fileSize,
        chunkSize: deal.chunkSize,
        storedEncrypted: deliveryVault.get(id),
        expectedCiphertextHash: deal.ciphertextHash as Hex | undefined,
        proof,
      });
      if (!res.ok) throw new EngineError(`Cheating proof rejected: ${res.reason}`, 409);
      return {
        deal: id,
        cheatingProved: true,
        reason: res.reason,
        sequenceNumber: await publish({
          kind: "dispute",
          deal: id,
          reason: res.reason,
          cheatingProved: true,
          ...(res.chunkIndex !== undefined && { chunkIndex: res.chunkIndex }),
          signature,
        }),
      };
    }

    if (deal.fileRoot && deal.sealedKey) {
      throw new EngineError("A cheating proof (key-mismatch or merkle-mismatch) is required to dispute a file/license deal", 400);
    }

    const stored = deliveryVault.get(id);
    if (stored?.codeFingerprint) usedCodeFingerprints.add(stored.codeFingerprint);
    const cheatingProved = deal.keyReleasedAt !== undefined;
    return {
      deal: id,
      ...(cheatingProved && { refuted: true }),
      sequenceNumber: await publish({
        kind: "dispute",
        deal: id,
        ...(reason && { reason }),
        ...(cheatingProved && { cheatingProved: true }),
        signature,
      }),
    };
  } finally {
    if (lockedCodeKey) inFlightDisputes.delete(lockedCodeKey);
    inFlightDisputes.delete(id);
  }
}
