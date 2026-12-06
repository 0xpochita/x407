import assert from "node:assert/strict";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { encodeHcs } from "../data/hcs";
import { canonical, legsOf, listingId, matchListings, open, parseListing, priceOf, saleLegs, signedBySeller, signingText, type Listing, type Signed } from "./listings";

const now = 1_800_000_000;
const account = privateKeyToAccount(generatePrivateKey());
const base: Listing = { seller: account.address, offer: "o".repeat(80), assetType: "a".repeat(40), assetClass: "D", want: "w".repeat(40), value: "9".repeat(15), terms: "t".repeat(120), expiresAt: now + 3600, discountBps: 5000, acceptPayment: "both", discoverable: true, nonce: Number.MAX_SAFE_INTEGER };

const signature = await account.signMessage({ message: signingText(base) });
const parsed = parseListing({ ...base, signature }, now);
assert.equal(canonical(parsed), canonical(base));
assert.equal(await signedBySeller(parsed), true);
assert.equal(await signedBySeller({ ...parsed, value: "1" }), false);
for (const wrong of [{ value: "0" }, { assetClass: "F" }, { cashbackBps: 5001 }, { searchShareBps: 501 }, { discountBps: 100, searchShareBps: 200 }, { expiresAt: now }, { discountBps: 5001 }, { want: "Not A Tag" }, { discoverable: "yes" }])
  assert.throws(() => parseListing({ ...base, signature, ...wrong }, now));

// the largest listing still fits one HCS message
encodeHcs({ v: 1, type: "offer", stream: "internal-ledger", epoch: 999999, reason: JSON.stringify({ ...base, id: listingId(base), signature }), ts: new Date().toISOString() });

const item = (seller: string, assetType: string, want: string, extra: Partial<Signed> = {}): Signed => ({ ...base, seller, assetType, want, value: "1000000", discountBps: 0, id: `${seller}-${assetType}`, signature, ...extra });
const pool = [item("A", "gpu", "data"), item("B", "data", "gpu"), item("C", "api", "code"), item("D", "code", "key"), item("E", "key", "api"), item("F", "solo", "nothing")];
assert.deepEqual(matchListings(pool).map((r) => r.map((l) => l.seller).sort()), [["A", "B"], ["C", "D", "E"]]);
assert.deepEqual(matchListings([item("A", "gpu", "data"), item("A", "data", "gpu")]), []);
assert.deepEqual(matchListings([item("A", "gpu", "data", { acceptPayment: "credit" }), item("B", "data", "gpu")]), []);

// class X is refused with a reason, and a catalogued type fixes its class
assert.throws(() => parseListing({ ...base, assetClass: "X", signature }, now), /class X/);
assert.throws(() => parseListing({ ...base, assetType: "social-account", signature }, now), /class X.*provider terms/);
assert.throws(() => parseListing({ ...base, assetType: "gift-card-code", assetClass: "D", signature }, now), /delivered as class C/);
assert.equal(parseListing({ ...base, assetType: "gift-card-code", assetClass: "C", signature }, now).assetClass, "C");
assert.equal(parseListing({ ...base, assetClass: "E", signature }, now).assetClass, "E");
// listings without the new fields keep their id; with them the fields are signed
assert.equal(canonical(base).includes("cashbackBps"), false);
assert.notEqual(listingId({ ...base, cashbackBps: 1 }), listingId(base));

// each buyer pays the seller of what it wants, after that seller's discount
const plain = legsOf([item("A", "gpu", "data"), item("B", "data", "gpu", { discountBps: 1000 })]);
assert.deepEqual(plain.map((l) => [l.debtor, l.creditor, l.amount]), [["A", "B", "900000"], ["B", "A", "1000000"]]);

// quick barter: 10% discount, 3% of it to the finder, 2% cashback
const sale = item("S", "gpu", "data", { discountBps: 1000, searchShareBps: 300, cashbackBps: 200 });
assert.deepEqual(saleLegs(sale, priceOf(sale), "B", "F").map((l) => [l.debtor, l.creditor, l.amount]), [["B", "S", "930000"], ["S", "F", "30000"], ["S", "B", "18000"]]);
// no finder, a party as finder, or a hidden listing: the whole discount stays with the buyer
for (const legs of [saleLegs(sale, "900000", "B"), saleLegs(sale, "900000", "B", "S"), saleLegs({ ...sale, discoverable: false }, "900000", "B", "F")])
  assert.deepEqual(legs.map((l) => l.amount), ["900000", "18000"]);
assert.equal(saleLegs(sale, "900000", "B", "F", 100)[1]!.amount, "10000");

assert.equal(open([item("A", "gpu", "data"), item("A", "gpu", "data"), item("B", "x", "y", { expiresAt: now })], now).length, 1);

// one-time code and file/license commitments are signed when present and fit HCS
const h = `0x${"a".repeat(64)}` as const;
assert.throws(() => parseListing({ ...base, fileRoot: h, signature }, now), /fileSize/);
assert.throws(() => parseListing({ ...base, fileSize: 100, signature }, now), /fileRoot/);
assert.throws(() => parseListing({ ...base, chunkSize: 512, signature }, now), /requires fileRoot/);
const fileListing: Listing = { ...base, offer: "dataset license", assetType: "dataset", assetClass: "D", want: "circle-credit", terms: "signed file root", fileRoot: h, fileSize: 2048, chunkSize: 512, keyCommitment: h, ciphertextHash: h };
const fileSig = await account.signMessage({ message: signingText(fileListing) });
const parsedFile = parseListing({ ...fileListing, signature: fileSig }, now);
assert.equal(parsedFile.fileSize, 2048);
assert.equal(await signedBySeller(parsedFile), true);
assert.equal(await signedBySeller({ ...parsedFile, fileSize: 2049 }), false);
encodeHcs({ v: 1, type: "offer", stream: "internal-ledger", epoch: 999999, reason: JSON.stringify({ ...fileListing, id: listingId(fileListing), signature: fileSig }), ts: new Date().toISOString() });

console.log("listings ok");
