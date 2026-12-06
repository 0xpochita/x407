import assert from "node:assert/strict";
import { parseEther } from "viem";
import { budgetWei, cronAllowed, firstEpoch, relayerKey } from "./cron-config";

const secret = "s".repeat(24);
const h = (o: Record<string, string>) => new Headers(o);
// closed without a secret, or with a short one; opened by either header
assert.equal(cronAllowed(h({ authorization: "Bearer x" }), undefined), "unset");
assert.equal(cronAllowed(h({}), "short"), "unset");
assert.equal(cronAllowed(h({}), secret), "denied");
assert.equal(cronAllowed(h({ authorization: `Bearer ${"t".repeat(24)}` }), secret), "denied");
assert.equal(cronAllowed(h({ authorization: `Bearer ${secret}` }), secret), "ok");
assert.equal(cronAllowed(h({ "x-cron-secret": secret }), secret), "ok");

// budget: default 0.5 HBAR, a bad value falls back, never more than the balance
assert.equal(budgetWei(undefined, parseEther("5")), parseEther("0.5"));
assert.equal(budgetWei("1", parseEther("5")), parseEther("1"));
assert.equal(budgetWei("abc", parseEther("5")), parseEther("0.5"));
assert.equal(budgetWei("1", parseEther("0.2")), parseEther("0.2"));

assert.equal(firstEpoch(100, undefined), 88);
assert.equal(firstEpoch(100, "3"), 97);
assert.equal(firstEpoch(5, "x"), 1);
assert.equal(firstEpoch(100, "9999"), 88);

assert.equal(relayerKey(undefined, "0x" + "ab".repeat(32)), "0x" + "ab".repeat(32));
assert.equal(relayerKey("nope", ""), undefined);
console.log("cron ok");
