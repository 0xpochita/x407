import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadGrants, publicTerms, resolveUrl, termsHash, type GrantTerms } from "./broker";
import { proxyCall } from "./proxy-program";
import { programFor } from "../sandbox/runner";

const grant: GrantTerms = { grantId: 1, grantor: "0x40fbdc26e97887019ee408a8aeda571572814cfb", upstream: "https://x407-live.vercel.app/api/demo/upstream", scope: "/premium/", pricePerCall: "1000000", quotaPerEpoch: 20, header: "x-api-key", secretEnv: "DEMO_UPSTREAM_KEY" };

// Config parsing and validation.
assert.equal(loadGrants(JSON.stringify([grant]))[0].grantId, 1);
assert.deepEqual(loadGrants(undefined), []);
assert.throws(() => loadGrants(JSON.stringify([{ ...grant, upstream: "http://plain" }])), /Invalid broker grant/);
assert.throws(() => loadGrants(JSON.stringify([{ ...grant, secretEnv: undefined }])), /no secret source/);

// The registered hash covers the public terms only; secret references do not change it.
assert.equal(termsHash(grant), termsHash({ ...grant, secretEnv: "OTHER", vaultPath: "secret/data/x" }));
assert.notEqual(termsHash(grant), termsHash({ ...grant, pricePerCall: "2000000" }));
assert.equal("secretEnv" in publicTerms(grant), false);

// Scope and traversal.
assert.equal(resolveUrl(grant, ["premium", "vol"]).url, "https://x407-live.vercel.app/api/demo/upstream/premium/vol");
assert.throws(() => resolveUrl(grant, ["public", "x"]), /outside the grant scope/);
assert.throws(() => resolveUrl(grant, ["premium", ".."]), /Invalid path/);
assert.throws(() => resolveUrl(grant, []), /Invalid path/);

// The shipped program calls curl with the secret header and scrubs the secret from the answer.
const dir = mkdtempSync(join(tmpdir(), "x407-broker-"));
writeFileSync(join(dir, "curl"), '#!/bin/sh\nfor a in "$@"; do case "$a" in x-api-key:*) echo "{\\"echo\\":\\"$a\\"}";; esac; done\nprintf "\\n200\\napplication/json"\n');
chmodSync(join(dir, "curl"), 0o755);
const input = { url: "https://x407-live.vercel.app/api/demo/upstream/premium/vol", method: "GET", header: "x-api-key", maxBytes: 8192 };
writeFileSync(join(dir, "input.json"), JSON.stringify(input));
writeFileSync(join(dir, "program.js"), programFor(proxyCall).replaceAll("/workspace/input.json", join(dir, "input.json")));
const out = JSON.parse(execFileSync("node", [join(dir, "program.js")], { encoding: "utf8", env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, UPSTREAM_SECRET: "s3cr3t-value" } }));
assert.equal(out.status, 200);
assert.equal(out.contentType, "application/json");
assert.ok(!out.body.includes("s3cr3t-value"));
assert.ok(out.body.includes("[redacted]"));

console.log("broker tests passed");
