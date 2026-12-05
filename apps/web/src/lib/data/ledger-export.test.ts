// bun src/lib/data/ledger-export.test.ts — fixtures use the real message shapes from topic 0.0.11747733.
import assert from "node:assert/strict";
import type { HcsRecord } from "./contracts";
import { csvCell, marginSummary, toCsv, toRows } from "./ledger-export";

const base = { v: 1 as const, epoch: 1, ts: "2026-12-05T15:48:50.359Z" };
const records: HcsRecord[] = [
  { ...base, type: "repay", stream: "internal-ledger", borrower: { label: "borrower", account: "0.0.11747707", team: "BuilderBorrower" }, amountTinybar: 10000000, feeTinybar: 150000000, txId: "0.0.11747707@1796485718.403130079", sequenceNumber: 11, consensusTimestamp: "1796485731.051388868" },
  { ...base, type: "repay", stream: "external-revenue", borrower: { label: "nimbus", account: "0.0.1", team: "A" }, amountTinybar: 200000000, feeTinybar: 10000000, txId: "0.0.1@1.2", sequenceNumber: 12, consensusTimestamp: "1796485800.000000001" },
  { ...base, type: "input", stream: "external-revenue", provider: { account: "0.0.11716440" }, amountTinybar: 1000000, invoiceId: "input-1", txId: "0.0.7162784@1796485777.319707827", reason: "=HYPERLINK(\"x\")", sequenceNumber: 16, consensusTimestamp: "1796485778.807226282" },
  { ...base, type: "default", stream: "external-revenue", borrower: { label: "late", account: "0.0.2" }, amountTinybar: 5000000, sequenceNumber: 17, consensusTimestamp: "1796485900.000000000" },
  { ...base, type: "register", stream: "internal-ledger", borrower: { label: "test", account: "0.0.11747706" }, sequenceNumber: 1, consensusTimestamp: "1796484566.084858215" },
];

const rows = toRows(records, "0.0.11747733");
assert.equal(rows.length, 5);
assert.equal(rows[0].amountHbar, 0.1);
assert.equal(rows[0].feeHbar, 1.5);
assert.equal(rows[0].txUrl, "https://hashscan.io/testnet/transaction/0.0.11747707@1796485718.403130079");
assert.equal(rows[4].txUrl, null);
assert.equal(rows[4].amountHbar, null);
assert.match(rows[0].messageUrl, /topic\/0\.0\.11747733\?s=1796485731\.051388868$/);

const m = marginSummary(records, 0.01);
assert.equal(m.externalFeesHbar, 0.1);
assert.equal(m.inputsHbar, 0.01);
assert.equal(m.lossesHbar, 0.05);
assert.equal(m.networkFeesHbar, 0.01);
assert.equal(m.netHbar, 0.03);
assert.equal(m.internal.feesHbar, 1.5); // team accounts never count as revenue

assert.equal(csvCell('a,"b"'), '"a,""b"""');
assert.equal(csvCell("=1+1"), "'=1+1");
assert.equal(csvCell(null), "");
const csv = toCsv(rows).trim().split("\n");
assert.equal(csv.length, 6);
assert.ok(csv[0].startsWith("seq,consensusTimestamp,type,stream"));
assert.ok(csv[3].includes("'=HYPERLINK"));

console.log("ledger-export tests passed");
