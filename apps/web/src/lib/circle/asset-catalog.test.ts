import assert from "node:assert/strict";
import { ASSET_CATALOG, REFUSED, catalogSummary, classify } from "./asset-catalog";

// Ids are unique and no refused id is also listed.
const ids = ASSET_CATALOG.map((e) => e.id);
assert.equal(new Set(ids).size, ids.length);
assert.ok(REFUSED.every((r) => !ids.includes(r.id)));
assert.ok(ASSET_CATALOG.length >= 85);

// Every class A-E is covered.
const s = catalogSummary();
for (const c of ["A", "B", "C", "D", "E"]) assert.ok((s.byClass[c] ?? 0) > 0, `class ${c} empty`);

// Catalog ids take their class; a wrong declared class is refused.
assert.deepEqual(classify("gpu-hours"), { ok: true, class: "D", entry: ASSET_CATALOG.find((e) => e.id === "gpu-hours") });
assert.equal(classify("NFT-ERC721").ok, true);
assert.match((classify("nft-erc721", "C") as { reason: string }).reason, /class A/);

// Refused types and class X fail with a reason; unknown free tags need a declared class.
assert.match((classify("social-account") as { reason: string }).reason, /class X/);
assert.equal(classify("my-custom-thing", "X").ok, false);
assert.equal(classify("my-custom-thing").ok, false);
assert.deepEqual(classify("my-custom-thing", "D"), { ok: true, class: "D" });

// Only items traded live are marked demonstrated.
assert.deepEqual(ASSET_CATALOG.filter((e) => e.status === "demonstrated").map((e) => e.id).sort(), ["api-key-delegable", "beta-invite", "circle-credit", "contract-lease", "data-feed-oracle", "finder-cashback", "fungible-token", "hbar-credit-loan", "model-inference", "nft-erc721"]);

console.log("asset catalog ok");
