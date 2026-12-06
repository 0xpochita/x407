// Client-safe EIP-1193 wallet helpers and pre-signing verification for /market barter flows.
import { bundleTermsHash, VOUCHER_TYPES } from "@x407/sdk/barter";
import { getAddress, isAddress, isAddressEqual, type Address, type Hex } from "viem";
import { formatUsdUnits, type CircleDeal, type CircleMember } from "../data/types";
import { saltOf } from "./bundle-plan";
import { acceptText, agreeText, counterId, counterText, deliveredText, verdictText } from "./deals";
import { ASSET_CLASSES, PAYMENTS, saleLegs, signingText, type Leg, type Listing, type Signed } from "./listings";

export const HEDERA_CHAIN_ID = 296;
export const HEDERA_CHAIN_HEX = "0x128";
export const HEDERA_TESTNET_ADD_PARAMS = {
  chainId: HEDERA_CHAIN_HEX,
  chainName: "Hedera Testnet",
  nativeCurrency: { name: "HBAR", symbol: "HBAR", decimals: 18 },
  rpcUrls: ["https://testnet.hashio.io/api"],
  blockExplorerUrls: ["https://hashscan.io/testnet"],
};

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000" as Address;
const ZERO_SIG = `0x${"0".repeat(130)}` as Hex;
const BUNDLE_TERMS_TYPES = { BundleTerms: [{ name: "termsHash", type: "bytes32" }] } as const;

export type Eip1193Provider = {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
  on?: (event: string, listener: (...args: unknown[]) => void) => void;
  removeListener?: (event: string, listener: (...args: unknown[]) => void) => void;
};

export type WalletSafetyCode =
  | "NO_PROVIDER"
  | "WRONG_NETWORK"
  | "NOT_MEMBER"
  | "SUSPENDED"
  | "HEADROOM_TOO_SMALL"
  | "BAD_INPUT"
  | "CIRCLE_MISMATCH"
  | "BUNDLES_MISMATCH"
  | "LEGS_MISMATCH"
  | "RECIPIENT_MISMATCH"
  | "AMOUNT_MISMATCH"
  | "TERMS_HASH_MISMATCH"
  | "NOT_A_PARTY";

export class WalletSafetyError extends Error {
  constructor(
    public readonly code: WalletSafetyCode,
    message: string,
  ) {
    super(message);
    this.name = "WalletSafetyError";
  }
}

export type PreparedBundle = {
  epoch: number;
  parties: string[];
  legs: { debtor: string; creditor: string; amount: string; cumulative: string; nonce: string }[];
  salt: string;
  termsHash: string;
  sign: {
    eachDebtor: { domain: { name: string; version: string; chainId: number; verifyingContract: string }; primaryType: string };
    eachParty: { domain: { name: string; version: string; chainId: number; verifyingContract: string }; primaryType: string; message: { termsHash: string } };
  };
};

export type ExpectedBundleTerms = {
  walletChainId: number;
  signerAddress: string;
  circleAddress: string;
  bundlesAddress?: string;
  dealIds: string[];
  expectedLegs: Leg[];
  member?: CircleMember;
};

export function parseMusdInput(raw: string): string {
  const s = raw.trim();
  if (!/^\d+(?:\.\d{1,6})?$/.test(s)) {
    throw new WalletSafetyError("BAD_INPUT", "Enter a positive mUSD amount (up to 6 decimals).");
  }
  const [whole, frac = ""] = s.split(".");
  const units = BigInt(whole!) * 1_000_000n + BigInt(frac.padEnd(6, "0"));
  if (units <= 0n) throw new WalletSafetyError("BAD_INPUT", "Amount must be greater than zero.");
  return units.toString();
}

export function assertHederaChain(chainId: number) {
  if (chainId !== HEDERA_CHAIN_ID) {
    throw new WalletSafetyError("WRONG_NETWORK", `Wrong network (chain ${chainId}). Switch wallet to Hedera testnet (chain 296).`);
  }
}

export function checkMemberEligibility(address: string, members: CircleMember[], requiredUnits?: bigint): CircleMember {
  if (!isAddress(address)) throw new WalletSafetyError("BAD_INPUT", "Invalid wallet address.");
  const member = members.find((m) => isAddress(m.address) && isAddressEqual(m.address, address));
  if (!member || member.status === "None" || member.status === "Pending") {
    throw new WalletSafetyError(
      "NOT_MEMBER",
      member?.status === "Pending"
        ? `Wallet ${address.slice(0, 6)}…${address.slice(-4)} is pending admission in the circle.`
        : `Wallet ${address.slice(0, 6)}…${address.slice(-4)} is not a member of the circle.`,
    );
  }
  if (member.status === "Suspended") {
    throw new WalletSafetyError("SUSPENDED", `Wallet ${address.slice(0, 6)}…${address.slice(-4)} is Suspended (credit limit 0 mUSD).`);
  }
  if (requiredUnits !== undefined && requiredUnits > 0n) {
    const avail = BigInt(member.headroom);
    if (requiredUnits > avail) {
      throw new WalletSafetyError(
        "HEADROOM_TOO_SMALL",
        `Headroom too small: need ${formatUsdUnits(requiredUnits)} mUSD, available ${formatUsdUnits(avail)} mUSD.`,
      );
    }
  }
  return member;
}

export async function connectInjectedWallet(provider: Eip1193Provider): Promise<{ address: Address; chainId: number }> {
  const accounts = (await provider.request({ method: "eth_requestAccounts" })) as string[];
  if (!Array.isArray(accounts) || !accounts[0] || !isAddress(accounts[0])) {
    throw new WalletSafetyError("NO_PROVIDER", "Wallet returned no account.");
  }
  const chainHex = (await provider.request({ method: "eth_chainId" })) as string;
  return { address: getAddress(accounts[0]), chainId: Number(chainHex) };
}

export async function switchToHederaTestnet(provider: Eip1193Provider): Promise<number> {
  try {
    await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: HEDERA_CHAIN_HEX }] });
  } catch (err) {
    const code = (err as { code?: number })?.code;
    if (code === 4902) {
      await provider.request({ method: "wallet_addEthereumChain", params: [HEDERA_TESTNET_ADD_PARAMS] });
    } else {
      throw err;
    }
  }
  const chainHex = (await provider.request({ method: "eth_chainId" })) as string;
  const next = Number(chainHex);
  assertHederaChain(next);
  return next;
}

export async function personalSign(provider: Eip1193Provider, address: Address, message: string): Promise<Hex> {
  const hexMsg = `0x${Array.from(new TextEncoder().encode(message), (b) => b.toString(16).padStart(2, "0")).join("")}`;
  const sig = await provider.request({ method: "personal_sign", params: [hexMsg, address] });
  if (typeof sig !== "string" || !/^0x[0-9a-fA-F]{130}$/.test(sig)) {
    throw new WalletSafetyError("BAD_INPUT", "Wallet returned an invalid signature.");
  }
  return sig as Hex;
}

export async function signTypedEip712(provider: Eip1193Provider, address: Address, typedData: unknown): Promise<Hex> {
  const json = JSON.stringify(typedData, (_k, v) => (typeof v === "bigint" ? v.toString() : v));
  const sig = await provider.request({ method: "eth_signTypedData_v4", params: [address, json] });
  if (typeof sig !== "string" || !/^0x[0-9a-fA-F]{130}$/.test(sig)) {
    throw new WalletSafetyError("BAD_INPUT", "Wallet returned an invalid EIP-712 signature.");
  }
  return sig as Hex;
}

export function buildListingDraft(input: {
  chainId: number;
  seller: string;
  members: CircleMember[];
  offer: string;
  assetType: string;
  assetClass: (typeof ASSET_CLASSES)[number];
  want: string;
  valueMusd: string;
  terms: string;
  ttlMinutes: number;
  discountBps: number;
  acceptPayment: (typeof PAYMENTS)[number];
  discoverable: boolean;
  nonce?: number;
  now?: number;
}): { listing: Listing; message: string } {
  assertHederaChain(input.chainId);
  const seller = getAddress(input.seller);
  checkMemberEligibility(seller, input.members);
  const nowSec = input.now ?? Math.floor(Date.now() / 1000);
  if (!Number.isInteger(input.ttlMinutes) || input.ttlMinutes < 1 || input.ttlMinutes > 30 * 24 * 60) {
    throw new WalletSafetyError("BAD_INPUT", "Expiry must be between 1 minute and 30 days.");
  }
  if (!Number.isInteger(input.discountBps) || input.discountBps < 0 || input.discountBps > 5000) {
    throw new WalletSafetyError("BAD_INPUT", "Discount must be 0 to 5000 bps (0–50%).");
  }
  const listing: Listing = {
    seller,
    offer: input.offer.trim(),
    assetType: input.assetType.trim(),
    assetClass: input.assetClass,
    want: input.want.trim(),
    value: parseMusdInput(input.valueMusd),
    terms: input.terms.trim(),
    expiresAt: nowSec + input.ttlMinutes * 60,
    discountBps: input.discountBps,
    acceptPayment: input.acceptPayment,
    discoverable: input.discoverable,
    nonce: input.nonce ?? Math.floor(Date.now() / 1000),
  };
  if (!listing.offer || listing.offer.length > 80) throw new WalletSafetyError("BAD_INPUT", "Offer title must be 1 to 80 characters.");
  if (!/^[a-z0-9][a-z0-9._-]{0,39}$/.test(listing.assetType)) throw new WalletSafetyError("BAD_INPUT", "Asset type must be lowercase a-z, 0-9, dot, dash, underscore.");
  if (!/^[a-z0-9][a-z0-9._-]{0,39}$/.test(listing.want)) throw new WalletSafetyError("BAD_INPUT", "Want tag must be lowercase a-z, 0-9, dot, dash, underscore.");
  return { listing, message: signingText(listing) };
}

export function buildAcceptDraft(input: {
  chainId: number;
  buyer: string;
  listing: Pick<Signed, "id" | "seller" | "discoverable">;
  members: CircleMember[];
  finder?: string;
}) {
  assertHederaChain(input.chainId);
  const buyer = getAddress(input.buyer);
  checkMemberEligibility(buyer, input.members);
  if (isAddressEqual(buyer, input.listing.seller as Address)) {
    throw new WalletSafetyError("BAD_INPUT", "Seller cannot accept their own listing.");
  }
  const finder = input.finder?.trim() ? getAddress(input.finder.trim()) : undefined;
  if (finder) {
    if (!input.listing.discoverable) throw new WalletSafetyError("BAD_INPUT", "This listing is not discoverable for finders.");
    if (isAddressEqual(finder, buyer) || isAddressEqual(finder, input.listing.seller as Address)) {
      throw new WalletSafetyError("BAD_INPUT", "Finder must be a third party.");
    }
  }
  return { buyer, ...(finder && { finder }), message: acceptText(input.listing.id, buyer, finder) };
}

export function buildCounterDraft(input: {
  chainId: number;
  buyer: string;
  listing: Pick<Signed, "id" | "seller">;
  members: CircleMember[];
  valueMusd: string;
  amount: string;
  schedule: string;
  ttlMinutes: number;
  now?: number;
}) {
  assertHederaChain(input.chainId);
  const buyer = getAddress(input.buyer);
  checkMemberEligibility(buyer, input.members);
  if (isAddressEqual(buyer, input.listing.seller as Address)) {
    throw new WalletSafetyError("BAD_INPUT", "Seller cannot counter their own listing.");
  }
  const value = parseMusdInput(input.valueMusd);
  const amount = input.amount.trim();
  if (!/^[1-9]\d*$/.test(amount)) throw new WalletSafetyError("BAD_INPUT", "Amount must be a positive integer.");
  const schedule = input.schedule.trim();
  if (!schedule || schedule.length > 80) throw new WalletSafetyError("BAD_INPUT", "Schedule must be 1 to 80 characters.");
  if (!Number.isInteger(input.ttlMinutes) || input.ttlMinutes < 1 || input.ttlMinutes > 30 * 24 * 60) {
    throw new WalletSafetyError("BAD_INPUT", "Offer expiry must be between 1 minute and 30 days.");
  }
  const expiresAt = (input.now ?? Math.floor(Date.now() / 1000)) + input.ttlMinutes * 60;
  const counter = { deal: input.listing.id, buyer, value, amount, schedule, expiresAt };
  return { ...counter, offerId: counterId(counter), message: counterText(counter) };
}

export function buildAgreeDraft(input: { chainId: number; seller: string; listingSeller: string; offerId: string }) {
  assertHederaChain(input.chainId);
  const seller = getAddress(input.seller);
  if (!isAddressEqual(seller, input.listingSeller as Address)) {
    throw new WalletSafetyError("BAD_INPUT", "Only the listing seller can agree to a counter-offer.");
  }
  if (!/^0x[0-9a-fA-F]{64}$/.test(input.offerId)) throw new WalletSafetyError("BAD_INPUT", "Invalid counter-offer id.");
  return { offer: input.offerId, message: agreeText(input.offerId) };
}

export function buildDeliveredDraft(input: { chainId: number; actor: string; deal: Pick<CircleDeal, "id" | "seller" | "assetClass">; evidence: string }) {
  assertHederaChain(input.chainId);
  const actor = getAddress(input.actor);
  if (!isAddressEqual(actor, input.deal.seller as Address)) {
    throw new WalletSafetyError("BAD_INPUT", "Only the deal seller can mark delivery.");
  }
  if (input.deal.assetClass === "A" || input.deal.assetClass === "E") {
    throw new WalletSafetyError("BAD_INPUT", `Class ${input.deal.assetClass} deals do not use off-chain markDelivered.`);
  }
  const evidence = input.evidence.trim();
  if (!evidence || evidence.length > 200) throw new WalletSafetyError("BAD_INPUT", "Delivery evidence must be 1 to 200 characters.");
  return { evidence, message: deliveredText(input.deal.id, evidence) };
}

export function buildVerdictDraft(input: {
  chainId: number;
  actor: string;
  deal: Pick<CircleDeal, "id" | "buyer">;
  kind: "confirm" | "dispute";
  reason?: string;
}) {
  assertHederaChain(input.chainId);
  const actor = getAddress(input.actor);
  if (!isAddressEqual(actor, input.deal.buyer as Address)) {
    throw new WalletSafetyError("BAD_INPUT", `Only the deal buyer can ${input.kind} delivery.`);
  }
  const reason = input.reason?.trim();
  if (reason && reason.length > 120) throw new WalletSafetyError("BAD_INPUT", "Dispute reason must be 120 characters or fewer.");
  return { kind: input.kind, ...(reason && { reason }), message: verdictText(input.kind, input.deal.id) };
}

/** Recompute expected bundle legs locally from user-selected deals so a modified server response is rejected. */
export function expectedLegsForDeals(deals: CircleDeal[]): Leg[] {
  const raw: Leg[] = [];
  for (const deal of deals) {
    if (!deal.listing) {
      throw new WalletSafetyError("LEGS_MISMATCH", `Deal ${deal.id.slice(0, 10)}… is missing its signed listing terms.`);
    }
    raw.push(...saleLegs(deal.listing, deal.price, deal.buyer, deal.finder));
  }
  const merged = new Map<string, Leg>();
  for (const l of raw) {
    const k = `${l.debtor}|${l.creditor}`.toLowerCase();
    merged.set(k, { ...l, amount: String(BigInt(merged.get(k)?.amount ?? 0) + BigInt(l.amount)) });
  }
  return [...merged.values()].filter((l) => l.amount !== "0");
}

/**
 * Client-side safety verification BEFORE signing any EIP-712 Voucher or BundleTerms.
 * Refuses wrong network, wrong circle or bundle contract, non-member/low headroom, altered recipients/amounts/legs, or forged termsHash.
 */
export function validatePreparedBundle(prepared: PreparedBundle, expected: ExpectedBundleTerms): {
  circle: Address;
  bundles: Address;
  parties: Address[];
  totalSignerDebt: bigint;
} {
  assertHederaChain(expected.walletChainId);
  if (!isAddress(expected.circleAddress)) throw new WalletSafetyError("CIRCLE_MISMATCH", "Expected circle address is missing.");
  const expectedCircle = getAddress(expected.circleAddress);
  const signer = getAddress(expected.signerAddress);

  const vd = prepared.sign?.eachDebtor?.domain;
  if (!vd || vd.name !== "X407" || vd.version !== "1" || vd.chainId !== HEDERA_CHAIN_ID || !isAddress(vd.verifyingContract)) {
    throw new WalletSafetyError("CIRCLE_MISMATCH", "Server returned an invalid EIP-712 voucher domain.");
  }
  if (!isAddressEqual(vd.verifyingContract, expectedCircle)) {
    throw new WalletSafetyError("CIRCLE_MISMATCH", `Circle address mismatch: server sent ${vd.verifyingContract}, expected ${expectedCircle}.`);
  }

  const bd = prepared.sign?.eachParty?.domain;
  if (!bd || bd.name !== "X407" || bd.version !== "1" || bd.chainId !== HEDERA_CHAIN_ID || !isAddress(bd.verifyingContract)) {
    throw new WalletSafetyError("BUNDLES_MISMATCH", "Server returned an invalid EIP-712 bundle domain.");
  }
  const bundlesContract = getAddress(bd.verifyingContract);
  if (isAddressEqual(bundlesContract, ZERO_ADDRESS) || isAddressEqual(bundlesContract, expectedCircle)) {
    throw new WalletSafetyError("BUNDLES_MISMATCH", `Invalid bundle contract address ${bundlesContract}.`);
  }
  if (expected.bundlesAddress && isAddress(expected.bundlesAddress) && !isAddressEqual(bundlesContract, expected.bundlesAddress)) {
    throw new WalletSafetyError("BUNDLES_MISMATCH", `Bundle contract mismatch: server sent ${bundlesContract}, expected ${expected.bundlesAddress}.`);
  }

  if (!Number.isInteger(prepared.epoch) || prepared.epoch <= 0) {
    throw new WalletSafetyError("LEGS_MISMATCH", "Server returned an invalid bundle epoch.");
  }
  if (!Array.isArray(prepared.legs) || prepared.legs.length !== expected.expectedLegs.length) {
    throw new WalletSafetyError(
      "LEGS_MISMATCH",
      `Bundle legs mismatch: server returned ${prepared.legs?.length ?? 0} legs, expected ${expected.expectedLegs.length}.`,
    );
  }

  for (let i = 0; i < expected.expectedLegs.length; i++) {
    const exp = expected.expectedLegs[i]!;
    const got = prepared.legs[i]!;
    if (!isAddress(got.debtor) || !isAddress(got.creditor) || !isAddress(exp.debtor) || !isAddress(exp.creditor)) {
      throw new WalletSafetyError("LEGS_MISMATCH", `Invalid address on bundle leg ${i + 1}.`);
    }
    if (!isAddressEqual(got.debtor, exp.debtor)) {
      throw new WalletSafetyError("LEGS_MISMATCH", `Debtor mismatch on leg ${i + 1}: server sent ${got.debtor}, expected ${exp.debtor}.`);
    }
    if (!isAddressEqual(got.creditor, exp.creditor)) {
      throw new WalletSafetyError("RECIPIENT_MISMATCH", `Recipient mismatch on leg ${i + 1}: server sent ${got.creditor}, expected ${exp.creditor}.`);
    }
    if (!/^[1-9]\d*$/.test(got.amount) || BigInt(got.amount) !== BigInt(exp.amount)) {
      throw new WalletSafetyError("AMOUNT_MISMATCH", `Amount mismatch on leg ${i + 1}: server sent ${got.amount}, expected ${exp.amount}.`);
    }
    if (!/^[1-9]\d*$/.test(got.cumulative) || BigInt(got.cumulative) < BigInt(got.amount)) {
      throw new WalletSafetyError("AMOUNT_MISMATCH", `Cumulative voucher amount on leg ${i + 1} is smaller than leg amount.`);
    }
    if (!/^[1-9]\d*$/.test(got.nonce)) {
      throw new WalletSafetyError("LEGS_MISMATCH", `Invalid voucher nonce on leg ${i + 1}.`);
    }
  }

  const expectedParties = [...new Map(expected.expectedLegs.flatMap((l) => [l.debtor, l.creditor]).map((a) => [a.toLowerCase(), getAddress(a)])).values()];
  if (!Array.isArray(prepared.parties) || prepared.parties.length !== expectedParties.length) {
    throw new WalletSafetyError("LEGS_MISMATCH", "Bundle parties do not match the selected deals.");
  }
  const parties = prepared.parties.map((p) => {
    if (!isAddress(p)) throw new WalletSafetyError("LEGS_MISMATCH", "Invalid party address in prepared bundle.");
    return getAddress(p);
  });
  for (let i = 0; i < expectedParties.length; i++) {
    if (!isAddressEqual(parties[i]!, expectedParties[i]!)) {
      throw new WalletSafetyError("LEGS_MISMATCH", `Party mismatch at index ${i}: server sent ${parties[i]}, expected ${expectedParties[i]}.`);
    }
  }
  if (!parties.some((p) => isAddressEqual(p, signer))) {
    throw new WalletSafetyError("NOT_A_PARTY", "Connected wallet is not a party in the selected bundle.");
  }

  const expectedSalt = saltOf(expected.dealIds, prepared.epoch);
  if (typeof prepared.salt !== "string" || prepared.salt.toLowerCase() !== expectedSalt.toLowerCase()) {
    throw new WalletSafetyError("TERMS_HASH_MISMATCH", "Bundle salt does not match selected deals and epoch.");
  }
  const computedTermsHash = bundleTermsHash({
    epoch: BigInt(prepared.epoch),
    parties,
    salt: prepared.salt as Hex,
    legs: prepared.legs.map((l) => ({
      debtor: getAddress(l.debtor),
      creditor: getAddress(l.creditor),
      cumulative: BigInt(l.cumulative),
      nonce: BigInt(l.nonce),
      voucherSignature: ZERO_SIG,
    })),
  });
  if (
    typeof prepared.termsHash !== "string" ||
    prepared.termsHash.toLowerCase() !== computedTermsHash.toLowerCase() ||
    prepared.sign.eachParty.message?.termsHash?.toLowerCase() !== prepared.termsHash.toLowerCase()
  ) {
    throw new WalletSafetyError("TERMS_HASH_MISMATCH", "Server termsHash does not match the bundle legs.");
  }

  const totalSignerDebt = prepared.legs
    .filter((l) => isAddressEqual(getAddress(l.debtor), signer))
    .reduce((sum, l) => sum + BigInt(l.amount), 0n);
  if (expected.member) {
    checkMemberEligibility(signer, [expected.member], totalSignerDebt);
  } else {
    checkMemberEligibility(signer, [], totalSignerDebt);
  }

  return { circle: expectedCircle, bundles: bundlesContract, parties, totalSignerDebt };
}

export async function signBundleForWallet(
  provider: Eip1193Provider,
  prepared: PreparedBundle,
  expected: ExpectedBundleTerms,
): Promise<{ voucherSignatures: Record<number, Hex>; partySignature: { index: number; signature: Hex } }> {
  const { circle, bundles, parties } = validatePreparedBundle(prepared, expected);
  const signer = getAddress(expected.signerAddress);
  const voucherSignatures: Record<number, Hex> = {};

  for (let i = 0; i < prepared.legs.length; i++) {
    const leg = prepared.legs[i]!;
    if (!isAddressEqual(getAddress(leg.debtor), signer)) continue;
    voucherSignatures[i] = await signTypedEip712(provider, signer, {
      domain: { name: "X407", version: "1", chainId: HEDERA_CHAIN_ID, verifyingContract: circle },
      types: VOUCHER_TYPES,
      primaryType: "Voucher",
      message: {
        epoch: String(prepared.epoch),
        debtor: getAddress(leg.debtor),
        creditor: getAddress(leg.creditor),
        cumulative: String(leg.cumulative),
        nonce: String(leg.nonce),
      },
    });
  }

  const partyIndex = parties.findIndex((p) => isAddressEqual(p, signer));
  const signature = await signTypedEip712(provider, signer, {
    domain: { name: "X407", version: "1", chainId: HEDERA_CHAIN_ID, verifyingContract: bundles },
    types: BUNDLE_TERMS_TYPES,
    primaryType: "BundleTerms",
    message: { termsHash: prepared.termsHash },
  });

  return { voucherSignatures, partySignature: { index: partyIndex, signature } };
}
