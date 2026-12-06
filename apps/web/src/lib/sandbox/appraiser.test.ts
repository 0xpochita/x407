import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ListResult, RunResult, Sandbox, Trace, TraceSpan, TraceSummary } from "@sandscale/sdk";
import { createStubs } from "../data/stubs";
import { encodeHcs } from "../data/hcs";
import {
  APPRAISAL_RUBRIC, APPRAISE_LLM_SANDBOX_PROGRAM, LLM_SANDBOX_PROGRAM_HASH, RUBRIC_HASH,
  appraiseLlmSandbox, buildLlmRequestBytes, combineWithRule, parseLlmProposal, sha256Hex,
} from "./appraise-llm";
import { appraiseRule } from "./appraise-rule";
import { appraise, clearAppraisalProofCacheForTests, getAppraisal, parseInput, type AppraisalProofData } from "./appraiser";
import { SANDSCALE_RECEIPT_NOTE, programFor, runIsolated, type SandboxTraceClient } from "./runner";

const { verifyAppraisalBundle, EXPECTED_LLM_PROGRAM_HASH } = (await import(
  new URL("../../../../../scripts/verify-appraisal.mjs", import.meta.url).href
)) as {
  EXPECTED_LLM_PROGRAM_HASH: string;
  verifyAppraisalBundle: (hcs: unknown, proof: unknown) => { ok: boolean; checks: { name: string; ok: boolean; info?: boolean; detail: string }[] };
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
const llmProg = APPRAISE_LLM_SANDBOX_PROGRAM
  .replaceAll("/workspace/input.json", join(llmDir, "input.json"))
  .replaceAll("/workspace/llm-req.json", join(llmDir, "llm-req.json"));
writeFileSync(join(llmDir, "program.js"), llmProg);
assert.equal(LLM_SANDBOX_PROGRAM_HASH, EXPECTED_LLM_PROGRAM_HASH);
assert.equal(typeof appraiseLlmSandbox, "function");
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
const olderCheck = verified.checks.find((c) => c.name === "receipt");
assert.equal(olderCheck?.ok, true);
assert.equal(olderCheck?.detail, "none (older run)");

// Sandscale run receipt: real SDK trace fixtures, retry on lag, HCS chunk durability, and verifier checks.
function makeSdkMockClient(opts: {
  sandboxId: string;
  runId: string;
  stdout: string;
  traceAttempts: (() => Promise<Trace | null>)[];
}): { client: SandboxTraceClient; stopCount: () => number } {
  const writes = new Map<string, { sha256: string; sizeBytes: number }>();
  let stops = 0;
  let listCalls = 0;
  const client = {
    sandboxes: {
      create: async (): Promise<Sandbox> => ({
        id: opts.sandboxId,
        status: "running",
        region: "us",
        raw: {},
      }),
      writeFile: async (_id: string, path: string, data: Uint8Array | string): Promise<void> => {
        const buf = typeof data === "string" ? Buffer.from(data, "utf8") : Buffer.from(data);
        writes.set(path, { sha256: sha256Hex(buf), sizeBytes: buf.byteLength });
      },
      run: async (): Promise<RunResult> => ({
        runId: opts.runId,
        exitCode: 0,
        stdout: opts.stdout,
        stderr: "",
        durationMs: 42,
        oomKilled: false,
        timedOut: false,
        streamed: false,
      }),
      stop: async (): Promise<void> => {
        stops++;
      },
    },
    traces: {
      list: async (): Promise<ListResult<TraceSummary>> => {
        const idx = Math.min(listCalls, opts.traceAttempts.length - 1);
        listCalls++;
        const nextTrace = await opts.traceAttempts[idx]();
        if (!nextTrace) return { data: [], pages: [{ region: "us", hasMore: false }] };
        const summary: TraceSummary = {
          traceId: nextTrace.traceId,
          region: nextTrace.region,
          durationMs: nextTrace.durationMs,
          spans: nextTrace.spans,
          errors: nextTrace.errors,
          sandboxes: nextTrace.sandboxes,
          vcpuHours: nextTrace.vcpuHours,
          usd: nextTrace.usd,
          status: nextTrace.status,
          raw: nextTrace.raw,
        };
        return { data: [summary], pages: [{ region: "us", hasMore: false }] };
      },
      get: async (): Promise<Trace> => {
        const idx = Math.min(Math.max(0, listCalls - 1), opts.traceAttempts.length - 1);
        const trace = await opts.traceAttempts[idx]();
        if (!trace) throw new Error("Trace not found");
        return {
          ...trace,
          spanList: trace.spanList.map((sp) => ({
            ...sp,
            files: sp.files.map((f) => {
              const w = writes.get(f.path);
              return w && f.sha256 === "__WRITTEN__" ? { ...f, sha256: w.sha256, sizeBytes: w.sizeBytes } : f;
            }),
          })),
        };
      },
    },
  } as unknown as SandboxTraceClient;
  return { client, stopCount: () => stops };
}

function makeSdkTrace(sandboxId: string, runId: string, includeCommand: boolean): Trace {
  const box = {
    sandboxId,
    workerId: "wk-us-01",
    runtime: "firecracker",
    isolation: "microvm",
    vcpu: 1,
    memoryMb: 512,
    region: "us",
  };
  const cost = { vcpuHours: 0.0001, usd: 0.0001 };
  const spanList: TraceSpan[] = [
    {
      traceId: `tr_${sandboxId}`,
      spanId: "sp_prog",
      kind: "file_write",
      name: "sandboxes.writeFile",
      status: "ok",
      durationMs: 3,
      auditEntryId: "aud_prog_1",
      files: [{ path: "/workspace/program.js", sha256: "__WRITTEN__" }],
      box,
      cost,
      dlpRules: [],
      raw: {},
    },
    {
      traceId: `tr_${sandboxId}`,
      spanId: "sp_in",
      kind: "file_write",
      name: "sandboxes.writeFile",
      status: "ok",
      durationMs: 2,
      auditEntryId: "aud_in_2",
      files: [{ path: "/workspace/input.json", sha256: "__WRITTEN__" }],
      box,
      cost,
      dlpRules: [],
      raw: {},
    },
  ];
  if (includeCommand) {
    spanList.push({
      traceId: `tr_${sandboxId}`,
      spanId: "sp_cmd",
      kind: "command",
      name: "sandboxes.run",
      status: "ok",
      durationMs: 42,
      auditEntryId: "aud_cmd_3",
      command: { runId, argv: ["node", "/workspace/program.js"], exitCode: 0, outputBytes: 120, oomKilled: false, timedOut: false },
      files: [],
      box,
      cost,
      dlpRules: [],
      raw: {},
    });
  }
  return {
    traceId: `tr_${sandboxId}`,
    region: "us",
    durationMs: 47,
    spans: spanList.length,
    errors: 0,
    sandboxes: [sandboxId],
    vcpuHours: 0.0001,
    usd: 0.0001,
    status: "ok",
    raw: {},
    spanList,
    hiddenSpans: 0,
    truncated: false,
    events: [],
  };
}

// 1) Lagging trace (empty -> partial -> complete on 3rd attempt) succeeds and attaches receipt.
const sbStdout = JSON.stringify({
  status: 200,
  responseBytesB64: Buffer.from(JSON.stringify({ content: [{ type: "text", text: '{"price":14,"low":12,"high":16,"confidence":0.8,"reason":"Receipt test"}' }] }), "utf8").toString("base64"),
});
const sbMock = makeSdkMockClient({
  sandboxId: "sb-receipt-1",
  runId: "run-receipt-1",
  stdout: sbStdout,
  traceAttempts: [
    async () => null,
    async () => makeSdkTrace("sb-receipt-1", "run-receipt-1", false),
    async () => makeSdkTrace("sb-receipt-1", "run-receipt-1", true),
  ],
});

const prevSandscaleKey = process.env.SANDSCALE_API_KEY;
process.env.SANDSCALE_API_KEY = "ss_test_mock_key";
try {
  const receiptStubs = createStubs([]);
  const receiptRes = await appraise(parsedLlmInput, {
    mode: "live",
    hcs: receiptStubs.hcs,
    model: "claude-sonnet-5-5",
    llmApiKey: "sk-ant-mock",
    ensureAllowlist: async () => ({ allowed: true }),
    runSandbox: (program, inp, opts) =>
      runIsolated(program, inp, opts, { client: sbMock.client, receiptRetries: 3, receiptRetryDelayMs: 1 }),
  });

  assert.equal(sbMock.stopCount(), 1);
  assert.equal(receiptRes.isolation, "sandscale");
  assert.equal(receiptRes.programHash, EXPECTED_LLM_PROGRAM_HASH);
  assert.equal(receiptRes.receipt?.traceId, "tr_sb-receipt-1");
  assert.equal(receiptRes.receipt?.runtime, "firecracker");
  assert.equal(receiptRes.receipt?.isolation, "microvm");
  assert.equal(receiptRes.receipt?.workerId, "wk-us-01");
  assert.equal(receiptRes.receipt?.note, SANDSCALE_RECEIPT_NOTE);
  assert.equal(receiptRes.receipt?.spans.length, 3);

  // Proof chunks fit HCS 1024B limit and survive cold cache reconstruction with receipt intact.
  const allReceiptHcs = await receiptStubs.hcs.read();
  for (const chunk of allReceiptHcs.filter((r) => r.type === "appraisal-proof" && r.proof?.appraisalSeq === receiptRes.id)) {
    const { sequenceNumber: _s, consensusTimestamp: _t, ...msg } = chunk;
    void _s; void _t;
    encodeHcs(msg);
  }
  clearAppraisalProofCacheForTests();
  const coldReceiptAppraisal = await getAppraisal(receiptRes.id!, { hcs: receiptStubs.hcs });
  assert.deepEqual(coldReceiptAppraisal.proofData, receiptRes.proofData);

  const verifiedReceipt = verifyAppraisalBundle(coldReceiptAppraisal, coldReceiptAppraisal.proofData);
  assert.equal(verifiedReceipt.ok, true);
  for (const name of ["receiptRuntime", "receiptRunId", "receiptInputHash", "receiptProgramHash"]) {
    assert.equal(verifiedReceipt.checks.find((c) => c.name === name)?.ok, true, `${name} should PASS`);
  }

  // Tampering 1 byte in receipt fields fails verification.
  const origProof = coldReceiptAppraisal.proofData!;
  const origReceipt = origProof.receipt!;
  assert.equal(
    verifyAppraisalBundle(coldReceiptAppraisal, {
      ...origProof,
      programHash: "0" + origProof.programHash!.slice(1),
    }).ok,
    false,
  );
  assert.equal(
    verifyAppraisalBundle(coldReceiptAppraisal, {
      ...origProof,
      receipt: { ...origReceipt, runtime: undefined },
    }).ok,
    false,
  );
  assert.equal(
    verifyAppraisalBundle(coldReceiptAppraisal, {
      ...origProof,
      receipt: {
        ...origReceipt,
        spans: origReceipt.spans.map((s) => (s.runId ? { ...s, runId: "wrong-run-id" } : s)),
      },
    }).ok,
    false,
  );
  assert.equal(
    verifyAppraisalBundle(coldReceiptAppraisal, {
      ...origProof,
      receipt: {
        ...origReceipt,
        spans: origReceipt.spans.map((s) => ({
          ...s,
          files: s.files.map((f) => (f.path === "/workspace/input.json" ? { ...f, sha256: "f" + f.sha256!.slice(1) } : f)),
        })),
      },
    }).ok,
    false,
  );

  // 2) Receipt-null path: trace never appears or errors -> receipt is null and appraisal stays valid.
  const missingTraceMock = makeSdkMockClient({
    sandboxId: "sb-receipt-null",
    runId: "run-receipt-null",
    stdout: sbStdout,
    traceAttempts: [
      async () => {
        throw new Error("Trace API temporarily unavailable");
      },
    ],
  });
  const nullStubs = createStubs([]);
  const nullRes = await appraise(parsedLlmInput, {
    mode: "live",
    hcs: nullStubs.hcs,
    model: "claude-sonnet-5-5",
    llmApiKey: "sk-ant-mock",
    ensureAllowlist: async () => ({ allowed: true }),
    runSandbox: (program, inp, opts) =>
      runIsolated(program, inp, opts, { client: missingTraceMock.client, receiptRetries: 2, receiptRetryDelayMs: 1 }),
  });
  assert.equal(nullRes.isolation, "sandscale");
  assert.equal(nullRes.receipt, null);
  assert.equal(nullRes.programHash, EXPECTED_LLM_PROGRAM_HASH);
  const nullHcs = await getAppraisal(nullRes.id!, { hcs: nullStubs.hcs });
  const nullVerified = verifyAppraisalBundle(nullHcs, nullHcs.proofData);
  assert.equal(nullVerified.ok, true);
  assert.match(nullVerified.checks.find((c) => c.name === "receipt")?.detail ?? "", /none \(Sandscale trace unavailable/);
} finally {
  if (prevSandscaleKey === undefined) delete process.env.SANDSCALE_API_KEY;
  else process.env.SANDSCALE_API_KEY = prevSandscaleKey;
}

console.log("appraiser tests passed");
