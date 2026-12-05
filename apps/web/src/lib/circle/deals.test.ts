import assert from "node:assert/strict";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { encodeHcs } from "../data/hcs";
import { acceptText, dealsFrom, handoverText, signedBy, type Accept, type Handover } from "./deals";
import type { Signed } from "./listings";

const buyer = privateKeyToAccount(generatePrivateKey());
const id = `0x${"1".repeat(64)}`;
const listing = { id, seller: "0xSeller", assetClass: "D", assetType: "gpu", value: "1000000", discountBps: 1000 } as unknown as Signed;
const accept = (who: string): Accept => ({ kind: "accept", deal: id, buyer: who, signature: "" });
const done: Handover = { kind: "handover", deal: id, evidence: "x", sellerSignature: "", buyerSignature: "" };

// the first accept wins; a handover before any accept does nothing
assert.deepEqual(dealsFrom([listing], [done]), []);
const [deal] = dealsFrom([listing], [accept("first"), accept("second")]);
assert.deepEqual([deal.buyer, deal.price, deal.handedOver], ["first", "900000", false]);
assert.equal(dealsFrom([listing], [accept("first"), done])[0].handedOver, true);
assert.deepEqual(dealsFrom([], [accept("first")]), []);

const signature = await buyer.signMessage({ message: acceptText(id, buyer.address) });
assert.equal(await signedBy(buyer.address, acceptText(id, buyer.address), signature), true);
assert.equal(await signedBy(buyer.address, handoverText(id, "x"), signature), false);
assert.notEqual(handoverText(id, "x"), handoverText(id, "y"));

// the largest handover entry fits one HCS message
const sig = `0x${"a".repeat(130)}`;
encodeHcs({ v: 1, type: "offer", stream: "internal-ledger", epoch: 999999, reason: JSON.stringify({ kind: "handover", deal: id, evidence: "e".repeat(200), sellerSignature: sig, buyerSignature: sig }), ts: new Date().toISOString() });
console.log("deals ok");
