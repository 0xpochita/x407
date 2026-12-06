import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createStubs } from "../data/stubs";
import { encodeHcs } from "../data/hcs";
import {
  APPRAISAL_RUBRIC, RUBRIC_HASH, appraiseLlmSandbox, buildLlmRequestBytes, combineWithRule, parseLlmProposal, sha256Hex,
} from "./appraise-llm";
import { appraiseRule } from "./appraise-rule";
import { appraise, clearAppraisalProofCacheForTests, getAppraisal, parseInput, type AppraisalProofData } from "./appraiser";
import { programFor } from "./runner";

const { verifyAppraisalBundle } = (await import(
  new URL("../../../../../scripts/verify-appraisal.mjs", import.meta.url).href
)) as {
  verifyAppraisalBundle: (hcs: unknown, proof: unknown) => { ok: boolean; checks: { name: string; ok: boolean; detail: string }[] };
};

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

// Validation rejects an unknown asset class, bad prices, and invalid mode.
assert.throws(() => parseInput({ asset: { ...asset, assetClass: "X" }, comparables: [] }), /assetClass/);
assert.throws(() => parseInput({ asset, comparables: [{ price: -1 }] }), /positive price/);
assert.throws(() => parseInput({ asset, comparables: [], mode: "invalid" }), /mode/);
assert.deepEqual(parseInput({ asset, askPrice: "5", comparables: [{ price: 4, ageDays: 2 }] }).comparables, [{ price: 4, ageDays: 2 }]);
assert.equal(parseInput({ asset, comparables: [], mode: "llm" }).mode, "llm");

// The program shipped to the sandbox gives the same answer as the in-process rule.
const dir = mkdtempSync(join(tmpdir(), "x407-appraiser-"));
const input = { asset, askPrice: 13, comparables: [11, 13, 15].map((price) => ({ price })) };
const program = programFor(appraiseRule).replaceAll("/workspace/input.json", join(dir, "input.json"));
writeFileSync(join(dir, "input.json"), JSON.stringify(input));
writeFileSync(join(dir, "program.js"), program);
const out = JSON.parse(execFileSync("node", [join(dir, "program.js")], { encoding: "utf8" }));
assert.deepEqual(out, appraiseRule(input));

// LLM schema validation & rule-band clamping.
const badLlm = Buffer.from(JSON.stringify({ content: [{ type: "text", text: '{"price":10,"low":20,"high":30,"confidence":0.5,"reason":"bad"}' }] }));
assert.throws(() => parseLlmProposal(badLlm), /bounds/);

const outOfBand = combineWithRule({ asset, askPrice: 30, comparables: [10, 12, 14, 16, 18].map((price) => ({ price })) }, five, {
  price: 100,
  low: 80,
  high: 120,
  confidence: 0.99,
  reason: "LLM guessed high",
});
assert.equal(outOfBand.clamped, true);
assert.equal(outOfBand.appraisal.price, 16);
assert.equal(outOfBand.appraisal.low, 16);
assert.equal(outOfBand.appraisal.high, 16);
assert.equal(outOfBand.appraisal.confidence, five.confidence);
assert.match(outOfBand.appraisal.reason, /clamped to rule band 12–16/);
assert.match(outOfBand.appraisal.reason, /advice only/);

// Sandboxed LLM curl program runs standalone, reads LLM_API_KEY only from env, and captures exact response bytes.
const llmDir = mkdtempSync(join(tmpdir(), "x407-llm-sb-"));
const mockBody = JSON.stringify({ id: "msg_1", content: [{ type: "text", text: '{"price":14,"low":12,"high":16,"confidence":0.5,"reason":"Matches comps"}' }] });
writeFileSync(
  join(llmDir, "curl"),
  `#!/bin/sh\necho '${mockBody}'\nprintf "\\n200"\n`,
);
chmodSync(join(llmDir, "curl"), 0o755);
const reqBytes = buildLlmRequestBytes(input, "claude-sonnet-5-5");
writeFileSync(join(llmDir, "input.json"), JSON.stringify({ requestBytesB64: reqBytes.toString("base64") }));
const llmProg = programFor(appraiseLlmSandbox)
  .replaceAll("/workspace/input.json", join(llmDir, "input.json"))
  .replaceAll("/workspace/llm-req.json", join(llmDir, "llm-req.json"));
writeFileSync(join(llmDir, "program.js"), llmProg);
const sbOut = JSON.parse(execFileSync("node", [join(llmDir, "program.js")], {
  encoding: "utf8",
  env: { ...process.env, PATH: `${llmDir}:${process.env.PATH}`, LLM_API_KEY: "sk-ant-test-secret" },
})) as { status: number; responseBytesB64: string };
assert.equal(sbOut.status, 200);
assert.equal(Buffer.from(sbOut.responseBytesB64, "base64").toString("utf8").trim(), mockBody);

// End-to-end LLM appraisal -> HCS record -> verify-appraisal.mjs PASS & 1-byte tamper -> FAIL.
const stubs = createStubs([]);
const parsedLlmInput = parseInput({
  asset,
  askPrice: 30,
  comparables: [10, 12, 14, 16, 18].map((price) => ({ price })),
  mode: "llm",
});
const res = await appraise(parsedLlmInput, {
  mode: "mock",
  hcs: stubs.hcs,
  model: "claude-sonnet-5-5",
  callLlm: async (req) => {
    assert.equal(sha256Hex(req), sha256Hex(buildLlmRequestBytes({ asset, askPrice: 30, comparables: [10, 12, 14, 16, 18].map((price) => ({ price })) }, "claude-sonnet-5-5")));
    return {
      responseBytes: Buffer.from(JSON.stringify({ content: [{ type: "text", text: '{"price":25,"low":13,"high":30,"confidence":0.9,"reason":"Slightly above band"}' }] }), "utf8"),
      isolation: "not isolated",
    };
  },
});

assert.equal(res.mode, "llm");
assert.equal(res.adviceOnly, true);
assert.equal(res.isolation, "not isolated");
assert.equal(res.clamped, true);
assert.equal(res.price, 16);
assert.equal(res.rubricHash, RUBRIC_HASH);
assert.ok(res.id && res.id > 0);
assert.ok(res.proofData);

const hcsRecord = (await stubs.hcs.read()).find((r) => r.sequenceNumber === res.id)!;
assert.equal(hcsRecord.appraisal?.model, "claude-sonnet-5-5");
assert.equal(hcsRecord.appraisal?.isolation, "not isolated");
assert.equal(hcsRecord.sandbox?.rubricHash, RUBRIC_HASH);
assert.equal(hcsRecord.sandbox?.llmRequestHash, res.llmRequestHash);
assert.equal(hcsRecord.sandbox?.llmResponseHash, res.llmResponseHash);
assert.equal(hcsRecord.sandbox?.inputHash, res.inputHash);
assert.equal(hcsRecord.sandbox?.outputHash, res.outputHash);
const { sequenceNumber: _seq, consensusTimestamp: _ct, ...hcsMsg } = hcsRecord;
void _seq; void _ct;
encodeHcs({ ...hcsMsg, sandbox: { ...hcsMsg.sandbox!, sandboxId: "12345678-1234-1234-1234-123456789012", runId: "12345678-1234-1234-1234-123456789012" } });

// Durable HCS proof chunks: every appraisal-proof message fits 1024B and survives cold-cache reconstruction.
const allHcs = await stubs.hcs.read();
const proofChunks = allHcs.filter((r) => r.type === "appraisal-proof" && r.proof?.appraisalSeq === res.id);
assert.ok(proofChunks.length >= 1);
for (const chunk of proofChunks) {
  const { sequenceNumber: _cSeq, consensusTimestamp: _cTs, ...msg } = chunk;
  void _cSeq; void _cTs;
  encodeHcs(msg);
}
clearAppraisalProofCacheForTests();
const coldLoaded = await getAppraisal(res.id!, { hcs: stubs.hcs });
assert.deepEqual(coldLoaded.proofData, res.proofData);
assert.equal(verifyAppraisalBundle(coldLoaded, coldLoaded.proofData).ok, true);

// Genuine bundle passes every check.
const verified = verifyAppraisalBundle(hcsRecord, res.proofData);
assert.equal(verified.ok, true);
assert.ok(verified.checks.every((c) => c.ok));

// Flipping 1 byte in any stored artifact flips verification to FAIL.
const tamper = (patch: Partial<AppraisalProofData>) => verifyAppraisalBundle(hcsRecord, { ...res.proofData!, ...patch }).ok;
assert.equal(tamper({ rubric: APPRAISAL_RUBRIC + " " }), false);
assert.equal(tamper({ input: { ...res.proofData!.input, askPrice: 31 } }), false);
const badReq = Buffer.from(res.proofData!.requestB64, "base64");
badReq[0] ^= 0x01;
assert.equal(tamper({ requestB64: badReq.toString("base64") }), false);
const badResp = Buffer.from(res.proofData!.responseB64, "base64");
badResp[0] ^= 0x01;
assert.equal(tamper({ responseB64: badResp.toString("base64") }), false);
assert.equal(tamper({ output: { ...res.proofData!.output, price: 15.99 } }), false);

console.log("appraiser tests passed");
