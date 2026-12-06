import assert from "node:assert/strict";
import type { CircleSnapshot } from "../data/types";
import { landingProof } from "./landing";

// Shapes and values of GET /api/circle/epochs/187 and /api/circle/members (testnet, 6 December 2026).
const A = "0x3521539a23D974B0647838b0Bd9B25B49cA85EF8";
const B = "0x83ebC35c5b49F4a8B4CB074eeE3B3E9ab6b72eC4";
const snap = (over: Partial<CircleSnapshot> = {}): CircleSnapshot => ({
  overview: {
    chainId: 296, decimals: 6, circle: "0xa9bd7a378cbe88c040136c8df5b1d5a9de060f87", token: "0x6d23a2735EE17db79b5b0e0a6ed9Df0292E8724B",
    params: { limitBps: 8000, growthBps: 1000, feeBps: 10, cap: "10000000000" }, reserveFund: "50000", admission: "open", members: 4, genesis: 1796491700,
    windows: { open: 300, clearing: 180, payment: 180 }, currentEpoch: 193, phase: "Open",
  },
  members: [
    { address: "0x4d1aC051662B3a70EEB254810267d33956d83C73", status: "Suspended", settledHistory: "15000000", stake: "98955000", creditLimit: "0", exposure: "0", headroom: "0" },
    { address: A, hederaAccount: "0.0.11756308", status: "Active", settledHistory: "0", stake: "99000000", creditLimit: "79200000", exposure: "0", headroom: "79200000" },
    { address: B, status: "Active", settledHistory: "0", stake: "99999100", creditLimit: "82909280", exposure: "0", headroom: "82909280" },
    { address: "0x1111111111111111111111111111111111111111", status: "None", settledHistory: "0", stake: "0", creditLimit: "0", exposure: "0", headroom: "0" },
  ],
  epochs: [],
  report: {
    epoch: 187, phase: "Final",
    totals: { gross: "13000000", cleared: "7500000", paid: "5500000", slashed: "0", fromReserve: "0", shortfall: "0", remaining: "0", clearedRatio: 0.5769 },
    members: [],
    edges: [
      { debtor: A, creditor: B, cumulative: "3000000", cleared: "1500000", paid: "1500000", remaining: "0", nonce: 1 },
    ],
    losses: [],
    cycles: [{ solver: "0x61799a8D2B25AEfb393dc149E71fE5bC794dEeDb", members: [A, B, A, B, A], amount: "1500000", txHash: "0xc535268becd4e092a0eb59dd5bfb895ea9c7a085edc071f1e134aa5557ba04b3" }],
  },
  listings: [], matches: [],
  assetTypes: { summary: { total: 0, refused: 0, byClass: {}, byStatus: {} }, classes: {}, entries: [] },
  ...over,
});

const p = landingProof(snap())!;
assert.equal(p.report?.epoch, 187);
assert.deepEqual([p.report?.gross, p.report?.cleared, p.report?.paid, p.report?.ratioPct], ["13", "7.5", "5.5", 57.7]);
assert.equal(p.report?.edges.length, 1);
assert.deepEqual([p.report?.edges[0].cumulative, p.report?.edges[0].cleared, p.report?.edges[0].cash], ["3", "1.5", "1.5"]);
assert.equal(p.report?.cycles[0].tx, "0xc535268becd4e092a0eb59dd5bfb895ea9c7a085edc071f1e134aa5557ba04b3");
assert.deepEqual([p.report?.cycles[0].size, p.report?.cycles[0].amount, p.report?.cycles[0].cleared, p.report?.cycles[0].solver], [5, "1.5", "7.5", "0x6179…EeDb"]);

// Multi-cycle epoch shape (epoch 207: 4-node x 5, 5-node x 2.5, 2-node x 2)
const pMulti = landingProof(
  snap({
    report: {
      epoch: 207,
      phase: "Final",
      totals: { gross: "71500000", cleared: "36500000", paid: "35000000", slashed: "0", fromReserve: "0", shortfall: "0", remaining: "0", clearedRatio: 0.5104 },
      members: [],
      edges: [],
      losses: [],
      cycles: [
        { solver: "0x61799a8D2B25AEfb393dc149E71fE5bC794dEeDb", members: [A, B, A, B], amount: "5000000", txHash: "0x1f8d" },
        { solver: "0x61799a8D2B25AEfb393dc149E71fE5bC794dEeDb", members: [A, B, A, B, A], amount: "2500000", txHash: "0xe427" },
        { solver: "0x61799a8D2B25AEfb393dc149E71fE5bC794dEeDb", members: [A, B], amount: "2000000", txHash: "0x3fbc" },
      ],
    },
  }),
)!;
assert.equal(pMulti.report?.cycles.length, 3);
assert.deepEqual(
  pMulti.report?.cycles.map((c) => [c.size, c.amount, c.cleared]),
  [
    [4, "5", "20"],
    [5, "2.5", "12.5"],
    [2, "2", "4"],
  ],
);
assert.deepEqual([p.limitPct, p.growthPct, p.reserve], [80, 10, "0.05"]);
assert.deepEqual([p.members.total, p.members.active, p.members.suspended], [4, 2, 1]);
assert.equal(p.members.rows.length, 3, "a name that never joined is not listed");
assert.equal(p.members.chips.length, 3);
assert.deepEqual([p.members.rows[0].status, p.members.rows[0].stake, p.members.rows[0].limit], ["Active", "100", "82.91"], "active members first, the largest stake first");
assert.equal(p.members.rows.at(-1)?.status, "Suspended");
assert.deepEqual(p.now, { epoch: 193, phase: "Open" });

// a circle without any signed debt has no report; an unreadable circle has no proof at all
assert.equal(landingProof(snap({ report: null }))?.report, null);
assert.equal(landingProof(snap({ report: { ...snap().report!, totals: { ...snap().report!.totals, gross: "0", cleared: "0", clearedRatio: null } } }))?.report?.ratioPct, null);
assert.equal(landingProof(snap({ overview: null })), null);
assert.equal(landingProof(undefined), null);

// When both epoch 207 (organic) and epoch 254 (8-member cycles) are present, landingProof defaults to 207 and keeps 254 in reports.
const pDual = landingProof(
  snap({
    epochs: [
      { epoch: 254, phase: "Final", gross: "99600000", cleared: "88000000", paid: "11600000", slashed: "0", fromReserve: "0", shortfall: "0", remaining: "0", clearedRatio: 0.8835 },
      { epoch: 207, phase: "Final", gross: "71500000", cleared: "36500000", paid: "35000000", slashed: "0", fromReserve: "0", shortfall: "0", remaining: "0", clearedRatio: 0.5104 },
    ],
    report: {
      epoch: 254,
      phase: "Final",
      totals: { gross: "99600000", cleared: "88000000", paid: "11600000", slashed: "0", fromReserve: "0", shortfall: "0", remaining: "0", clearedRatio: 0.8835 },
      members: [],
      edges: [],
      losses: [],
      cycles: [],
    },
    reports: {
      207: {
        epoch: 207,
        phase: "Final",
        totals: { gross: "71500000", cleared: "36500000", paid: "35000000", slashed: "0", fromReserve: "0", shortfall: "0", remaining: "0", clearedRatio: 0.5104 },
        members: [],
        edges: [],
        losses: [],
        cycles: [],
      },
      254: {
        epoch: 254,
        phase: "Final",
        totals: { gross: "99600000", cleared: "88000000", paid: "11600000", slashed: "0", fromReserve: "0", shortfall: "0", remaining: "0", clearedRatio: 0.8835 },
        members: [],
        edges: [],
        losses: [],
        cycles: [],
      },
    },
  }),
)!;
assert.equal(pDual.report?.epoch, 207);
assert.equal(pDual.reports[254]?.epoch, 254);
assert.deepEqual(pDual.clearedEpochs, [254, 207]);
console.log("landing ok");
