import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Address } from "viem";
import { createStubs } from "../data/stubs";
import { brokerCall, loadGrants, publicTerms, resolveUrl, termsHash, type GrantTerms } from "./broker";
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

// The shipped program calls curl with the secret header, disables redirects (--max-redirs 0), and scrubs the secret from the answer.
const dir = mkdtempSync(join(tmpdir(), "x407-broker-"));
writeFileSync(join(dir, "curl"), '#!/bin/sh\nargs="$*"\nfor a in "$@"; do case "$a" in x-api-key:*) echo "{\\"echo\\":\\"$a\\",\\"args\\":\\"$args\\"}";; esac; done\nprintf "\\n200\\napplication/json"\n');
chmodSync(join(dir, "curl"), 0o755);
const input = { url: "https://x407-live.vercel.app/api/demo/upstream/premium/vol", method: "GET", header: "x-api-key", maxBytes: 8192 };
writeFileSync(join(dir, "input.json"), JSON.stringify(input));
writeFileSync(join(dir, "program.js"), programFor(proxyCall).replaceAll("/workspace/input.json", join(dir, "input.json")));
const out = JSON.parse(execFileSync("node", [join(dir, "program.js")], { encoding: "utf8", env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, UPSTREAM_SECRET: "s3cr3t-value" } }));
assert.equal(out.status, 200);
assert.equal(out.contentType, "application/json");
assert.ok(!out.body.includes("s3cr3t-value"));
assert.ok(out.body.includes("[redacted]"));
assert.ok(out.body.includes("--max-redirs 0"));
assert.ok(out.body.includes("--proto =https"));

// Hardening: quota slot reserved before upstream call (no parallel race), rolled back on failure, and one voucher = one in-flight call.
const b64 = (v: unknown) => Buffer.from(JSON.stringify(v), "utf8").toString("base64");
const circle = "0x0000000000000000000000000000000000000407" as Address;
const token = "0x0000000000000000000000000000000000000409" as Address;
const debtor = "0x0000000000000000000000000000000000000001" as Address;
const sig = `0x${"a".repeat(130)}`;
const makeHeader = (nonce: number) => b64({ x402Version: 2, scheme: "x407-credit", network: "eip155:296", circle, voucher: { epoch: "1", debtor, creditor: grant.grantor, cumulative: String(nonce * 1_000_000), nonce: String(nonce) }, signature: sig });

const quotaGrant: GrantTerms = { ...grant, grantId: 9, quotaPerEpoch: 1 };
const stubs = createStubs([]);
let releaseRun!: () => void;
const holdRun = new Promise<void>((r) => { releaseRun = r; });
const baseDeps = {
  mode: "live" as const,
  grants: [quotaGrant],
  checkGrant: async () => {},
  token: async () => token,
  circle: () => circle,
  hcs: stubs.hcs,
  verify: async () => ({ isValid: true }),
  settle: async () => ({ success: true, transaction: `0x${"b".repeat(64)}` }),
  secret: () => ({ opts: { network: "allowlist" as const, env: { UPSTREAM_SECRET: "x" } }, source: "server-env" as const }),
};

const challenge = await brokerCall(new Request('https://example.test/api/broker/grants/9/proxy/premium/vol'), 9, ['premium','vol'], baseDeps);
assert.equal(challenge.status, 402);
const required = await challenge.json() as {accepts: {extra: {circle: string}}[]};
assert.equal(required.accepts[0].extra.circle, circle);
const encoded = challenge.headers.get('payment-required');
assert(encoded);
assert.equal(JSON.parse(Buffer.from(encoded, 'base64').toString()).accepts[0].extra.circle, circle);

// 1) Parallel quota race + same-voucher in-flight guard.
let calls = 0;
const firstReq = brokerCall(
  new Request("https://example.test/api/broker/grants/9/proxy/premium/vol", { headers: { "payment-signature": makeHeader(1) } }),
  9,
  ["premium", "vol"],
  {
    ...baseDeps,
    run: async () => {
      calls++;
      await holdRun;
      return { stdout: JSON.stringify({ status: 200, contentType: "application/json", body: '{"ok":true}', truncated: false }), inputHash: "in", outputHash: "out", sandboxId: "sb", runId: "r1", isolation: "sandscale" as const };
    },
  },
);
await new Promise((r) => setTimeout(r, 15));

// Same voucher concurrently -> 409 voucher_in_flight.
await assert.rejects(
  brokerCall(
    new Request("https://example.test/api/broker/grants/9/proxy/premium/vol", { headers: { "payment-signature": makeHeader(1) } }),
    9,
    ["premium", "vol"],
    { ...baseDeps, run: async () => { throw new Error("must not run"); } },
  ),
  (err: { status?: number; message?: string }) => err.status === 409 && err.message === "voucher_in_flight",
);

// Different voucher concurrently when quotaPerEpoch = 1 is already reserved in-flight -> 429.
await assert.rejects(
  brokerCall(
    new Request("https://example.test/api/broker/grants/9/proxy/premium/vol", { headers: { "payment-signature": makeHeader(2) } }),
    9,
    ["premium", "vol"],
    { ...baseDeps, run: async () => { throw new Error("must not run"); } },
  ),
  (err: { status?: number }) => err.status === 429,
);

releaseRun();
assert.equal((await firstReq).status, 200);
assert.equal(calls, 1);

// 2) Quota slot is returned when upstream fails (502 / redirect), allowing the next valid call to succeed.
const stubs2 = createStubs([]);
const failRes = await brokerCall(
  new Request("https://example.test/api/broker/grants/9/proxy/premium/vol", { headers: { "payment-signature": makeHeader(3) } }),
  9,
  ["premium", "vol"],
  {
    ...baseDeps,
    hcs: stubs2.hcs,
    run: async () => ({ stdout: JSON.stringify({ status: 302, contentType: "text/plain", body: "", truncated: false }), inputHash: "in", outputHash: "out", sandboxId: "sb", runId: "r2", isolation: "sandscale" as const }),
  },
);
assert.equal(failRes.status, 502);
const retryRes = await brokerCall(
  new Request("https://example.test/api/broker/grants/9/proxy/premium/vol", { headers: { "payment-signature": makeHeader(4) } }),
  9,
  ["premium", "vol"],
  {
    ...baseDeps,
    hcs: stubs2.hcs,
    run: async () => ({ stdout: JSON.stringify({ status: 200, contentType: "application/json", body: '{"ok":true}', truncated: false }), inputHash: "in", outputHash: "out", sandboxId: "sb", runId: "r3", isolation: "sandscale" as const }),
  },
);
assert.equal(retryRes.status, 200);

console.log("broker tests passed");
