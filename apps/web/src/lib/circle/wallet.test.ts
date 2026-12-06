import assert from "node:assert/strict";
import { verifyVoucher } from "@x407/sdk/barter";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { hashTypedData, recoverTypedDataAddress, type Address, type Hex } from "viem";
import { saltOf } from "./bundle-plan";
import {
  buildAcceptDraft,
  buildAgreeDraft,
  buildCounterDraft,
  buildDeliveredDraft,
  buildListingDraft,
  buildVerdictDraft,
  expectedLegsForDeals,
  parseMusdInput,
  signBundleForWallet,
  validatePreparedBundle,
  WalletSafetyError,
  type Eip1193Provider,
  type PreparedBundle,
} from "./wallet";
import { bundleTermsHash } from "@x407/sdk/barter";
import type { CircleDeal, CircleMember } from "../data/types";
import { listingId, signingText, type Signed } from "./listings";

const sellerAcc = privateKeyToAccount(generatePrivateKey());
const buyerAcc = privateKeyToAccount(generatePrivateKey());
const attackerAcc = privateKeyToAccount(generatePrivateKey());

const CIRCLE = "0xa9bd7a378cbe88c040136c8df5b1d5a9de060f87" as Address;
const BUNDLES = "0xa87a7a0287f87b75d6f6411c276367d10db2698f" as Address;
const OTHER = "0x000000000000000000000000000000000000dead" as Address;

const members: CircleMember[] = [
  { address: sellerAcc.address, status: "Active", settledHistory: "0", stake: "100000000", creditLimit: "80000000", exposure: "0", headroom: "80000000" },
  { address: buyerAcc.address, status: "Active", settledHistory: "0", stake: "100000000", creditLimit: "80000000", exposure: "30000000", headroom: "50000000" },
  { address: attackerAcc.address, status: "Suspended", settledHistory: "0", stake: "0", creditLimit: "0", exposure: "0", headroom: "0" },
];

// 1) mUSD parsing and personal_sign message drafts
assert.equal(parseMusdInput("25.5"), "25500000");
assert.throws(() => parseMusdInput("0"), /greater than zero/);
assert.throws(() => parseMusdInput("1.1234567"), /up to 6 decimals/);

const draft = buildListingDraft({
  chainId: 296,
  seller: sellerAcc.address,
  members,
  offer: "Appraisal run",
  assetType: "price-appraisal",
  assetClass: "D",
  want: "nft-erc721",
  valueMusd: "25",
  terms: "HCS hashed output",
  ttlMinutes: 60,
  discountBps: 0,
  acceptPayment: "both",
  discoverable: true,
  nonce: 1,
  now: 1700000000,
});
assert.equal(draft.message, signingText(draft.listing));

const signedListing: Signed = { ...draft.listing, id: listingId(draft.listing), signature: `0x${"1".repeat(130)}` };
const deal: CircleDeal = {
  id: signedListing.id,
  seller: sellerAcc.address,
  buyer: buyerAcc.address,
  assetClass: "D",
  assetType: "price-appraisal",
  price: "25000000",
  handedOver: true,
  disputed: false,
  listing: signedListing,
};

// Wrong network, non-member, suspended checks
assert.throws(
  () => buildAcceptDraft({ chainId: 1, buyer: buyerAcc.address, listing: signedListing, members }),
  (e: unknown) => e instanceof WalletSafetyError && e.code === "WRONG_NETWORK",
);
assert.throws(
  () => buildCounterDraft({ chainId: 296, buyer: attackerAcc.address, listing: signedListing, members, valueMusd: "20", amount: "1", schedule: "now", ttlMinutes: 60 }),
  (e: unknown) => e instanceof WalletSafetyError && e.code === "SUSPENDED",
);
assert.throws(
  () => buildAgreeDraft({ chainId: 296, seller: buyerAcc.address, listingSeller: sellerAcc.address, offerId: `0x${"2".repeat(64)}` }),
  /Only the listing seller/,
);
assert.throws(
  () => buildDeliveredDraft({ chainId: 296, actor: buyerAcc.address, deal, evidence: "run-1" }),
  /Only the deal seller/,
);
assert.throws(
  () => buildVerdictDraft({ chainId: 296, actor: sellerAcc.address, deal, kind: "confirm" }),
  /Only the deal buyer/,
);

// 2) Prepared bundle validation: valid baseline
const expectedLegs = expectedLegsForDeals([deal]);
assert.deepEqual(expectedLegs, [{ debtor: buyerAcc.address, creditor: sellerAcc.address, amount: "25000000" }]);
const epoch = 175;
const parties = [buyerAcc.address, sellerAcc.address];
const salt = saltOf([deal.id], epoch);
const zeroSig = `0x${"0".repeat(130)}` as Hex;
const termsHash = bundleTermsHash({
  epoch: BigInt(epoch),
  parties,
  salt,
  legs: [{ debtor: buyerAcc.address, creditor: sellerAcc.address, cumulative: 25000000n, nonce: 1n, voucherSignature: zeroSig }],
});

const goodPrepared: PreparedBundle = {
  epoch,
  parties,
  legs: [{ debtor: buyerAcc.address, creditor: sellerAcc.address, amount: "25000000", cumulative: "25000000", nonce: "1" }],
  salt,
  termsHash,
  sign: {
    eachDebtor: { domain: { name: "X407", version: "1", chainId: 296, verifyingContract: CIRCLE }, primaryType: "Voucher" },
    eachParty: { domain: { name: "X407", version: "1", chainId: 296, verifyingContract: BUNDLES }, primaryType: "BundleTerms", message: { termsHash } },
  },
};

const baseExpected = {
  walletChainId: 296,
  signerAddress: buyerAcc.address,
  circleAddress: CIRCLE,
  bundlesAddress: BUNDLES,
  dealIds: [deal.id],
  expectedLegs,
  member: members[1],
};

// Malicious server / mismatch checks MUST refuse BEFORE signing
assert.throws(
  () => validatePreparedBundle({ ...goodPrepared, sign: { ...goodPrepared.sign, eachDebtor: { domain: { name: "X407", version: "1", chainId: 296, verifyingContract: OTHER }, primaryType: "Voucher" } } }, baseExpected),
  (e: unknown) => e instanceof WalletSafetyError && e.code === "CIRCLE_MISMATCH",
);
assert.throws(
  () => validatePreparedBundle({ ...goodPrepared, sign: { ...goodPrepared.sign, eachParty: { domain: { name: "X407", version: "1", chainId: 296, verifyingContract: OTHER }, primaryType: "BundleTerms", message: { termsHash } } } }, baseExpected),
  (e: unknown) => e instanceof WalletSafetyError && e.code === "BUNDLES_MISMATCH",
);
assert.throws(
  () => validatePreparedBundle({ ...goodPrepared, sign: { ...goodPrepared.sign, eachDebtor: { domain: { name: "X407", version: "1", chainId: 1, verifyingContract: CIRCLE }, primaryType: "Voucher" } } }, baseExpected),
  (e: unknown) => e instanceof WalletSafetyError && e.code === "CIRCLE_MISMATCH",
);
assert.throws(
  () => validatePreparedBundle({ ...goodPrepared, legs: [{ ...goodPrepared.legs[0]!, creditor: attackerAcc.address }] }, baseExpected),
  (e: unknown) => e instanceof WalletSafetyError && e.code === "RECIPIENT_MISMATCH",
);
assert.throws(
  () => validatePreparedBundle({ ...goodPrepared, legs: [{ ...goodPrepared.legs[0]!, amount: "99000000" }] }, baseExpected),
  (e: unknown) => e instanceof WalletSafetyError && e.code === "AMOUNT_MISMATCH",
);
assert.throws(
  () => validatePreparedBundle({ ...goodPrepared, termsHash: `0x${"f".repeat(64)}` }, baseExpected),
  (e: unknown) => e instanceof WalletSafetyError && e.code === "TERMS_HASH_MISMATCH",
);
assert.throws(
  () => validatePreparedBundle(goodPrepared, { ...baseExpected, walletChainId: 11155111 }),
  (e: unknown) => e instanceof WalletSafetyError && e.code === "WRONG_NETWORK",
);
assert.throws(
  () => validatePreparedBundle(goodPrepared, { ...baseExpected, member: { ...members[1]!, headroom: "10000000" } }),
  (e: unknown) => e instanceof WalletSafetyError && e.code === "HEADROOM_TOO_SMALL",
);
assert.throws(
  () => validatePreparedBundle(goodPrepared, { ...baseExpected, member: undefined }),
  (e: unknown) => e instanceof WalletSafetyError && e.code === "NOT_MEMBER",
);

// 3) Malicious server refuses before calling eth_signTypedData_v4; valid bundle signs EIP-712 Voucher + BundleTerms cleanly
let signCalls = 0;
const mockProvider: Eip1193Provider = {
  request: async ({ method, params }) => {
    if (method === "eth_signTypedData_v4") {
      signCalls++;
      const typed = JSON.parse(String(params![1])) as {
        domain: { name: string; version: string; chainId: number; verifyingContract: Address };
        types: Record<string, readonly { name: string; type: string }[]>;
        primaryType: "Voucher" | "BundleTerms";
        message: Record<string, string>;
      };
      if (typed.primaryType === "Voucher") {
        return buyerAcc.signTypedData({
          domain: typed.domain,
          types: { Voucher: typed.types.Voucher! },
          primaryType: "Voucher",
          message: {
            epoch: BigInt(typed.message.epoch!),
            debtor: typed.message.debtor as Address,
            creditor: typed.message.creditor as Address,
            cumulative: BigInt(typed.message.cumulative!),
            nonce: BigInt(typed.message.nonce!),
          },
        });
      }
      return buyerAcc.signTypedData({
        domain: typed.domain,
        types: { BundleTerms: typed.types.BundleTerms! },
        primaryType: "BundleTerms",
        message: { termsHash: typed.message.termsHash as Hex },
      });
    }
    throw new Error(`unexpected method ${method}`);
  },
};

// Refuses tampered recipient without ever calling eth_signTypedData_v4
await assert.rejects(
  signBundleForWallet(mockProvider, { ...goodPrepared, legs: [{ ...goodPrepared.legs[0]!, creditor: attackerAcc.address }] }, baseExpected),
  (e: unknown) => e instanceof WalletSafetyError && e.code === "RECIPIENT_MISMATCH",
);
assert.equal(signCalls, 0);

// Signs valid bundle and recovers both EIP-712 signatures
const signed = await signBundleForWallet(mockProvider, goodPrepared, baseExpected);
assert.equal(signCalls, 2);
assert.equal(
  await verifyVoucher(CIRCLE, { epoch: BigInt(epoch), debtor: buyerAcc.address, creditor: sellerAcc.address, cumulative: 25000000n, nonce: 1n }, signed.voucherSignatures[0]!),
  true,
);
const recoveredParty = await recoverTypedDataAddress({
  domain: { name: "X407", version: "1", chainId: 296, verifyingContract: BUNDLES },
  types: { BundleTerms: [{ name: "termsHash", type: "bytes32" }] },
  primaryType: "BundleTerms",
  message: { termsHash: termsHash as Hex },
  signature: signed.partySignature.signature,
});
assert.equal(recoveredParty.toLowerCase(), buyerAcc.address.toLowerCase());
assert.equal(
  hashTypedData({
    domain: { name: "X407", version: "1", chainId: 296, verifyingContract: BUNDLES },
    types: { BundleTerms: [{ name: "termsHash", type: "bytes32" }] },
    primaryType: "BundleTerms",
    message: { termsHash: termsHash as Hex },
  }).length,
  66,
);

console.log("market wallet safety ok");
