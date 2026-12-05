import assert from "node:assert/strict";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { encodeHcs } from "../data/hcs";
import { canonical, legsOf, listingId, matchListings, open, parseListing, signedBySeller, signingText, type Listing, type Signed } from "./listings";

const now = 1_800_000_000;
const account = privateKeyToAccount(generatePrivateKey());
const base: Listing = { seller: account.address, offer: "o".repeat(80), assetType: "a".repeat(40), assetClass: "D", want: "w".repeat(40), value: "9".repeat(15), terms: "t".repeat(120), expiresAt: now + 3600, discountBps: 5000, acceptPayment: "both", discoverable: true, nonce: Number.MAX_SAFE_INTEGER };

const signature = await account.signMessage({ message: signingText(base) });
const parsed = parseListing({ ...base, signature }, now);
assert.equal(canonical(parsed), canonical(base));
assert.equal(await signedBySeller(parsed), true);
assert.equal(await signedBySeller({ ...parsed, value: "1" }), false);
for (const wrong of [{ value: "0" }, { assetClass: "E" }, { expiresAt: now }, { discountBps: 5001 }, { want: "Not A Tag" }, { discoverable: "yes" }])
  assert.throws(() => parseListing({ ...base, signature, ...wrong }, now));

// the largest listing still fits one HCS message
encodeHcs({ v: 1, type: "offer", stream: "internal-ledger", epoch: 999999, reason: JSON.stringify({ ...base, id: listingId(base), signature }), ts: new Date().toISOString() });

const item = (seller: string, assetType: string, want: string, extra: Partial<Signed> = {}): Signed => ({ ...base, seller, assetType, want, value: "1000000", discountBps: 0, id: `${seller}-${assetType}`, signature, ...extra });
const pool = [item("A", "gpu", "data"), item("B", "data", "gpu"), item("C", "api", "code"), item("D", "code", "key"), item("E", "key", "api"), item("F", "solo", "nothing")];
assert.deepEqual(matchListings(pool).map((r) => r.map((l) => l.seller).sort()), [["A", "B"], ["C", "D", "E"]]);
assert.deepEqual(matchListings([item("A", "gpu", "data"), item("A", "data", "gpu")]), []);
assert.deepEqual(matchListings([item("A", "gpu", "data", { acceptPayment: "credit" }), item("B", "data", "gpu")]), []);

// each buyer pays the seller of what it wants, after that seller's discount
const legs = legsOf([item("A", "gpu", "data"), item("B", "data", "gpu", { discountBps: 1000 })]);
assert.deepEqual(legs.map((l) => [l.debtor, l.creditor, l.amount]), [["A", "B", "900000"], ["B", "A", "1000000"]]);

assert.equal(open([item("A", "gpu", "data"), item("A", "gpu", "data"), item("B", "x", "y", { expiresAt: now })], now).length, 1);
console.log("listings ok");
