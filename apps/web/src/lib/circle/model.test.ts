import assert from "node:assert/strict";
import { encodeAbiParameters, encodeEventTopics, decodeEventLog } from "viem";
import { circleAbi } from "./abi";
import { clearedRatio, committedOf, dealsOf, edgesOf, memberAddresses, memberLine, netting, unloggedEpochEvents, type CircleEvent } from "./model";

const [a, b, c] = ["0x00000000000000000000000000000000000000aa", "0x00000000000000000000000000000000000000bb", "0x00000000000000000000000000000000000000cc"] as const;
const ev = (name: string, args: Record<string, unknown>, txHash = `0x${name}`): CircleEvent => ({ name, args, txHash, ts: "" });
const voucher = (debtor: string, creditor: string, cumulative: number, nonce = 1) => ev("VoucherRegistered", { epoch: BigInt(1), debtor, creditor, cumulative: BigInt(cumulative), nonce: BigInt(nonce), assetRef: "0x0" });

// vouchers are cumulative; a ring A->B->C->A nets down to the differences
const events = [ev("Joined", { member: a }), ev("Joined", { member: b }), ev("Joined", { member: c }), voucher(a, b, 400), voucher(a, b, 1000, 2), voucher(b, c, 900), voucher(c, a, 800)];
assert.equal(memberAddresses(events).length, 3);
const edges = edgesOf(events, 1);
assert.deepEqual(edges.map((e) => e.amount), ["1000", "900", "800"]);
const { gross, net } = netting(edges);
assert.equal(gross, BigInt(2700));
assert.deepEqual([net.get(a), net.get(b), net.get(c)], [BigInt(-200), BigInt(100), BigInt(100)]);

assert.equal(clearedRatio(BigInt(2700), BigInt(200)), 0.9259);
assert.equal(clearedRatio(BigInt(0), BigInt(0)), null);
const done = [...events, ev("EpochCommitted", { epoch: BigInt(1), tradeValue: BigInt(2700), cashMoved: BigInt(200) })];
assert.equal(committedOf(done, 1)!.clearedRatio, 0.9259);
assert.equal(committedOf(events, 1), null);

assert.equal(memberLine(a, { net: BigInt(0), status: 0 }, BigInt(-200), false).status, 202);
assert.equal(memberLine(a, { net: BigInt(-200), status: 1 }, BigInt(-200), true).status, 402);
assert.equal(memberLine(a, { net: BigInt(-200), status: 3 }, BigInt(-200), true).status, 409);
assert.equal(memberLine(b, { net: BigInt(100), status: 4 }, BigInt(100), true).status, 200);

const lock = ev("AssetLocked", { dealId: BigInt(7), seller: a, buyer: b, assetContract: c, tokenId: BigInt(1), amount: BigInt(1), epoch: BigInt(1), expiry: BigInt(99) });
assert.equal(dealsOf([lock])[0].status, "Locked");
assert.equal(dealsOf([lock, ev("EscrowCompleted", { dealId: BigInt(7), buyer: b })])[0].status, "Completed");

// an epoch event is written to HCS once
const closed = ev("EpochClosed", { epoch: BigInt(1) }, "0x1");
assert.equal(unloggedEpochEvents([...events, closed], new Set()).length, 1);
assert.equal(unloggedEpochEvents([closed], new Set(["EpochClosed:0x1"])).length, 0);

// the ABI decodes a log the way the mirror node returns it
const topics = encodeEventTopics({ abi: circleAbi, eventName: "VoucherRegistered", args: { epoch: BigInt(1), debtor: a, creditor: b } });
const data = encodeAbiParameters([{ type: "uint256" }, { type: "uint64" }, { type: "bytes32" }], [BigInt(5), BigInt(1), `0x${"0".repeat(64)}`]);
const decoded = decodeEventLog({ abi: circleAbi, data, topics: topics as [`0x${string}`] });
assert.equal((decoded.args as { cumulative: bigint }).cumulative, BigInt(5));
console.log("circle ok");
