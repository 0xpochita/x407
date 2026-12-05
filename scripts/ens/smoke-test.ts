import assert from "node:assert/strict";
import {
  checkCredit,
  createEnsAdapter,
  getAgentIdentity,
  getSepoliaClient,
  listCreditSubnames,
} from "../../apps/web/src/lib/data/ens";

async function main() {
  const client = getSepoliaClient();
  const ens = createEnsAdapter();

  // 1. Verify agent.credit.x407.eth ENSIP-26 records
  const selfIdentity = await getAgentIdentity("agent.credit.x407.eth", { client });
  console.log("agent.credit.x407.eth identity:", JSON.stringify(selfIdentity, null, 2));
  assert.ok(selfIdentity, "agent.credit.x407.eth must resolve");
  assert.ok(selfIdentity.context, "agent-context must be set");
  assert.equal(selfIdentity.endpoints.web, "https://x407.app");

  // 2. Create a live smoke-test borrower subname via EnsAdapter (AGENT writes credit.*, OWNER writes hedera.account)
  const label = `smoke-${Date.now().toString().slice(-6)}`;
  console.log(`Creating live subname ${label}.credit.x407.eth...`);
  const created = await ens.createSubname(label, {
    limit: 5,
    score: 60,
    status: "active",
    hederaAccount: "0.0.999999",
    endpoint: "https://smoke.example/agent",
    offer: { kind: "service", title: "Smoke inference", priceHbar: 0.5, endpoint: "https://smoke.example/infer" },
  });
  console.log("createSubname txHashes:", created.txHashes);

  // 3. Read back via getCredit & checkCredit (request-time live ENS read)
  const rec = await ens.getCredit(label);
  console.log("getCredit:", JSON.stringify(rec));
  assert.ok(rec);
  assert.equal(rec.limit, 5);
  assert.equal(rec.score, 60);
  assert.equal(rec.status, "active");
  assert.equal(rec.hederaAccount, "0.0.999999");

  const chk = await checkCredit(label, { client });
  console.log("checkCredit:", JSON.stringify(chk));
  assert.equal(chk.eligible, true);
  assert.equal(chk.limit, 5);

  // 4. Update credit limit & score (AGENT only)
  const upd = await ens.setCredit(label, { limit: 6.25, score: 68 });
  console.log("setCredit txHash:", upd.txHash);
  const recAfter = await ens.getCredit(label);
  assert.equal(recAfter?.limit, 6.25);
  assert.equal(recAfter?.score, 68);

  // 5. Enumerate via Linked events
  const names = await listCreditSubnames({ client });
  console.log("Linked live subnames:", names);
  assert.ok(names.includes(`${label}.credit.x407.eth`));

  // 6. Default + prune (AGENT marks defaulted, OWNER unlinks recordId=0)
  const def = await ens.setCredit(label, { status: "defaulted", limit: 0 });
  console.log("default txHash:", def.txHash);
  const chkDefaulted = await checkCredit(label, { client });
  assert.equal(chkDefaulted.status, "defaulted");
  assert.equal(chkDefaulted.eligible, false);

  const pruned = await ens.prune(label);
  console.log("prune txHash:", pruned.txHash);
  const afterPrune = await checkCredit(label, { client });
  console.log("after prune checkCredit:", JSON.stringify(afterPrune));
  assert.equal(afterPrune.status, "unknown");
  assert.equal(afterPrune.eligible, false);

  const namesAfter = await listCreditSubnames({ client });
  assert.ok(!namesAfter.includes(`${label}.credit.x407.eth`), "pruned name must be absent from live Linked list");
  console.log("LIVE SMOKE TEST PASSED");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
