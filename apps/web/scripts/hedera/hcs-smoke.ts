// bun scripts/hedera/hcs-smoke.ts  — publish one register message for TEST and read it back.
import { createHcsAdapter } from "../../src/lib/data/hcs";
const hcs = createHcsAdapter();
const pub = await hcs.publish({ v: 1, type: "register", stream: "internal-ledger", epoch: 0, borrower: { label: "test", account: process.env.TEST_ACCOUNT ?? "0.0.11747706", team: "x407-test" }, ts: new Date().toISOString() });
console.log("published", pub);
await new Promise((r) => setTimeout(r, 6000));
console.log((await hcs.read()).map((r) => `${r.sequenceNumber} ${r.type} ${r.borrower?.label}`));
process.exit(0);
