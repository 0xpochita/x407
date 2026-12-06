import assert from "node:assert/strict";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { encodeHcs } from "../data/hcs";
import { acceptText, counterId, dealsFrom, deliveredText, handoverText, notReady, replayBoard, signedBy, takedownText, type Accept, type Counter, type Entry, type Handover } from "./deals";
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

// a counter-offer becomes a deal only when agreed before it expires
const counter: Counter = { kind: "counter", deal: id, buyer: "b", value: "700000", amount: "3", schedule: "daily", expiresAt: 100, signature: "" };
const agreed = (at: number): Entry => ({ kind: "agree", deal: id, counter: counterId(counter), signature: "", at });
assert.deepEqual(dealsFrom([listing], [counter, agreed(101)]), []);
assert.deepEqual(dealsFrom([listing], [agreed(50)]), []);
const [haggled] = dealsFrom([listing], [counter, agreed(50), accept("late")]);
assert.deepEqual([haggled.buyer, haggled.price, haggled.amount, haggled.schedule], ["b", "700000", "3", "daily"]);

// off-chain delivery: vouchers wait for a confirmation or an undisputed window
const state = (...more: Entry[]) => dealsFrom([listing], [accept("b"), ...more])[0];
const sent: Entry = { kind: "delivered", deal: id, evidence: "x", signature: "", at: 1000 };
const mark = (kind: "confirm" | "dispute"): Entry => ({ kind, deal: id, signature: "" });
assert.match(notReady(state(), 5000, 60)!, /not marked/);
assert.match(notReady(state(sent), 1059, 60)!, /waiting/);
assert.equal(notReady(state(sent), 1060, 60), null);
assert.match(notReady(state(sent, mark("dispute")), 5000, 60)!, /disputed/);
assert.equal(notReady(state(sent, mark("confirm")), 1001, 60), null);
assert.equal(notReady(state(sent, mark("dispute"), mark("confirm")), 1001, 60), null);
assert.equal(notReady({ ...state(), assetClass: "E" }, 0, 60), null);
assert.match(notReady(state(sent, { kind: "bundle", deals: [id], termsHash: "t", txHash: "h" }), 5000, 60)!, /already bundled/);

const signature = await buyer.signMessage({ message: acceptText(id, buyer.address) });
assert.equal(await signedBy(buyer.address, acceptText(id, buyer.address), signature), true);
assert.equal(await signedBy(buyer.address, handoverText(id, "x"), signature), false);
assert.notEqual(handoverText(id, "x"), handoverText(id, "y"));

// the largest handover entry fits one HCS message
const sig = `0x${"a".repeat(130)}`;
encodeHcs({ v: 1, type: "offer", stream: "internal-ledger", epoch: 999999, reason: JSON.stringify({ kind: "handover", deal: id, evidence: "e".repeat(200), sellerSignature: sig, buyerSignature: sig }), ts: new Date().toISOString() });
encodeHcs({ v: 1, type: "offer", stream: "internal-ledger", epoch: 999999, reason: JSON.stringify({ ...counter, deal: id, buyer: `0x${"b".repeat(40)}`, value: "9".repeat(15), amount: "9".repeat(15), schedule: "s".repeat(80), expiresAt: 9999999999, signature: sig }), ts: new Date().toISOString() });

// takedown before accept removes listing; takedown after key release never cancels it
const codeListing = { ...listing, assetClass: "C", assetType: "gift-card-code", keyCommitment: `0x${"c".repeat(64)}`, ciphertextHash: `0x${"d".repeat(64)}` } as unknown as Signed;
const preTakedown = replayBoard([codeListing], [{ kind: "takedown", deal: id, signature: sig }, accept("late")]);
assert.equal(preTakedown.takenDown.has(id), true);
assert.equal(preTakedown.deals.length, 0);
const postRelease = replayBoard([codeListing], [
  accept("buyer"),
  { kind: "key-released", deal: id, ciphertextHash: `0x${"d".repeat(64)}`, keyCommitment: `0x${"c".repeat(64)}`, voucherHash: `0x${"e".repeat(64)}`, at: 2000 },
  { kind: "takedown", deal: id, signature: sig },
]);
assert.equal(postRelease.takenDown.has(id), false);
assert.equal(postRelease.deals[0]?.keyReleasedAt, 2000);
assert.notEqual(deliveredText(id, "ev"), deliveredText(id, "ev", undefined, `0x${"1".repeat(64)}`));
assert.equal(takedownText(id), `x407:takedown:1:${id}`);
// sealedKey + delivered and code-vault fit in one HCS message
encodeHcs({ v: 1, type: "offer", stream: "internal-ledger", epoch: 999999, reason: JSON.stringify({ kind: "delivered", deal: id, evidence: "url", sealedKey: { ephemeralPub: `0x${"1".repeat(64)}`, iv: `0x${"2".repeat(24)}`, tag: `0x${"3".repeat(32)}`, ciphertext: `0x${"4".repeat(64)}` }, ciphertextHash: `0x${"5".repeat(64)}`, signature: sig }), ts: new Date().toISOString() });
encodeHcs({ v: 1, type: "offer", stream: "internal-ledger", epoch: 999999, reason: JSON.stringify({ kind: "code-vault", deal: id, ciphertext: `0x${"a".repeat(64)}`, iv: `0x${"b".repeat(24)}`, tag: `0x${"c".repeat(32)}`, wrappedKey: { ciphertext: `0x${"d".repeat(132)}`, iv: `0x${"e".repeat(24)}`, tag: `0x${"f".repeat(32)}` } }), ts: new Date().toISOString() });

console.log("deals ok");
