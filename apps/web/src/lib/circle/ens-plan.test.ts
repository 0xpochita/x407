import assert from "node:assert/strict";
import { planWrites } from "./ens-plan";

const members = [
  { account: "0.0.1", status: "Active", creditLimit: "80000000" },
  { account: "0.0.2", status: "Suspended", creditLimit: "0" },
  { account: null, status: "Active", creditLimit: "5" },
  { account: "0.0.3", status: "Pending", creditLimit: "5" },
];
const name = (label: string, hederaAccount: string, limit = "", status = "") => ({ name: `${label}.credit.x407.eth`, hederaAccount, limit, status });

const writes = planWrites(members, [name("a", "0.0.1"), name("b", "0.0.2", "50", "Suspended"), name("c", "0.0.3"), name("d", "0.0.9")]);
assert.deepEqual(writes.map((w) => `${w.name.split(".")[0]} ${w.key}=${w.value}`), ["a x407.circle.limit=80000000", "a x407.circle.status=Active", "b x407.circle.limit=0"]);
assert.ok(writes.every((w) => !w.key.startsWith("credit.")));
// nothing to do once the records match
assert.deepEqual(planWrites(members, [name("a", "0.0.1", "80000000", "Active")]), []);
console.log("circle ens ok");
