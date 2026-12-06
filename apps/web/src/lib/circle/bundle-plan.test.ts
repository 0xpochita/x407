import assert from "node:assert/strict";
import { planLegs, saltOf } from "./bundle-plan";
import type { Deal } from "./deals";
import type { Signed } from "./listings";

const listing = (id: string, seller: string, more: Partial<Signed> = {}) => ({ id, seller, value: "1000000", discountBps: 0, discoverable: true, ...more }) as Signed;
const deal = (id: string, seller: string, buyer: string, price: string, more: Partial<Deal> = {}): Deal =>
  ({ id, seller, buyer, price, assetClass: "A", assetType: "t", handedOver: false, disputed: false, ...more });
const listings = [listing("1", "A", { discountBps: 1000, searchShareBps: 500, cashbackBps: 100 }), listing("2", "B")];
const deals = [deal("1", "A", "B", "900000", { finder: "F" }), deal("2", "B", "A", "1000000")];

// a two-way barter with a finder: legs on one pair are added up
const plan = planLegs(["1", "2"], deals, listings, 0, 60);
assert.deepEqual(plan.legs.map((l) => [l.debtor, l.creditor, l.amount]), [["B", "A", "950000"], ["A", "F", "50000"], ["A", "B", "1009000"]]);
assert.deepEqual(plan.parties, ["B", "A", "F"]);
assert.throws(() => planLegs(["1", "1"], deals, listings, 0, 60), /different/);
assert.throws(() => planLegs(["3"], deals, listings, 0, 60), /Unknown deal/);
assert.throws(() => planLegs(["2"], [deal("2", "B", "A", "1", { assetClass: "D" })], listings, 0, 60), /not marked it delivered/);
assert.notEqual(saltOf(["1"], 1), saltOf(["1"], 2));
console.log("bundle plan ok");
