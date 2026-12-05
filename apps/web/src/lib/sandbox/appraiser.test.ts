import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { appraiseRule } from "./appraise-rule";
import { parseInput } from "./appraiser";
import { programFor } from "./runner";

const asset = { title: "GPU hour", assetType: "compute", assetClass: "D" as const };

// Five comparables: the median is the middle price, the band is the quartiles.
const five = appraiseRule({ asset, askPrice: 30, comparables: [10, 12, 14, 16, 18].map((price) => ({ price })) });
assert.equal(five.price, 14);
assert.equal(five.low, 12);
assert.equal(five.high, 16);
assert.equal(five.verdict, "overpriced");
assert.ok(five.confidence > 0 && five.confidence <= 0.95);

// Older sales weigh less, so a fresh high sale moves the median up.
const aged = appraiseRule({ asset, comparables: [{ price: 10, ageDays: 120 }, { price: 10, ageDays: 120 }, { price: 20, ageDays: 0 }] });
assert.equal(aged.price, 20);

// Without comparables the asking price gives a wide, low-confidence band.
const none = appraiseRule({ asset, askPrice: 40, comparables: [] });
assert.deepEqual([none.price, none.low, none.high, none.confidence, none.verdict], [40, 30, 50, 0.2, "no-data"]);

// Validation rejects an unknown asset class and bad prices.
assert.throws(() => parseInput({ asset: { ...asset, assetClass: "X" }, comparables: [] }), /assetClass/);
assert.throws(() => parseInput({ asset, comparables: [{ price: -1 }] }), /positive price/);
assert.deepEqual(parseInput({ asset, askPrice: "5", comparables: [{ price: 4, ageDays: 2 }] }).comparables, [{ price: 4, ageDays: 2 }]);

// The program shipped to the sandbox gives the same answer as the in-process rule.
const dir = mkdtempSync(join(tmpdir(), "x407-appraiser-"));
const input = { asset, askPrice: 13, comparables: [11, 13, 15].map((price) => ({ price })) };
const program = programFor(appraiseRule).replaceAll("/workspace/input.json", join(dir, "input.json"));
writeFileSync(join(dir, "input.json"), JSON.stringify(input));
writeFileSync(join(dir, "program.js"), program);
const out = JSON.parse(execFileSync("node", [join(dir, "program.js")], { encoding: "utf8" }));
assert.deepEqual(out, appraiseRule(input));

console.log("appraiser tests passed");
