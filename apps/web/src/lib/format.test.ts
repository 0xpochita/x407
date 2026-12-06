import assert from "node:assert/strict";
import { formatHbar } from "./format";

assert.equal(formatHbar(3.55), "3.55 HBAR");
assert.equal(formatHbar(3), "3 HBAR");
assert.equal(formatHbar(0.1), "0.1 HBAR");
assert.equal(formatHbar(1.234), "1.23 HBAR");
// a sign is added to positive amounts only when asked for
assert.equal(formatHbar(0.5, "+"), "+0.5 HBAR");
// a negative amount has one real minus sign and never a "+" in front of it
assert.equal(formatHbar(-4.58), "\u22124.58 HBAR");
assert.equal(formatHbar(-4.58, "+"), "\u22124.58 HBAR");
// zero and values that round to zero have no sign at all
assert.equal(formatHbar(0, "+"), "0 HBAR");
assert.equal(formatHbar(-0.001, "+"), "0 HBAR");
console.log("format ok");
