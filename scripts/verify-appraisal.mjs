#!/usr/bin/env node
// Verifies an HCS appraisal record by recomputing hashes from stored data and printing PASS/FAIL per check.
// Usage: node scripts/verify-appraisal.mjs <appraisal-id> [proof-file.json]
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { gunzipSync } from "node:zlib";

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

export function verifyAppraisalBundle(hcsRecord, proofData) {
  const checks = [];
  const add = (name, ok, detail) => checks.push({ name, ok: Boolean(ok), detail });

  if (!hcsRecord || hcsRecord.type !== "appraisal" || !hcsRecord.sandbox || !hcsRecord.appraisal) {
    add("hcsRecord", false, "missing appraisal or sandbox fields on HCS record");
    return { ok: false, checks };
  }
  const sb = hcsRecord.sandbox;
  const ap = hcsRecord.appraisal;

  if (!proofData || typeof proofData !== "object") {
    add("proofData", false, "missing stored proofData (pass proof-file.json or fetch from cached API)");
    return { ok: false, checks };
  }

  // 1) inputHash
  const computedInputHash = proofData.input !== undefined ? sha256(Buffer.from(JSON.stringify(proofData.input), "utf8")) : "";
  add(
    "inputHash",
    Boolean(sb.inputHash && computedInputHash && computedInputHash === sb.inputHash),
    `expected=${sb.inputHash || "missing"} computed=${computedInputHash || "missing"}`,
  );

  // 2) outputHash + appraisal summary fields
  const computedOutputHash = proofData.output !== undefined ? sha256(Buffer.from(JSON.stringify(proofData.output), "utf8")) : "";
  const fieldsMatch =
    proofData.output &&
    proofData.output.price === ap.price &&
    proofData.output.low === ap.low &&
    proofData.output.high === ap.high &&
    proofData.output.confidence === ap.confidence &&
    proofData.output.verdict === ap.verdict;
  add(
    "outputHash",
    Boolean(sb.outputHash && computedOutputHash && computedOutputHash === sb.outputHash && fieldsMatch),
    `expected=${sb.outputHash || "missing"} computed=${computedOutputHash || "missing"} fieldsMatch=${Boolean(fieldsMatch)}`,
  );

  if (ap.mode === "llm" || sb.rubricHash || sb.llmRequestHash || sb.llmResponseHash) {
    // 3) rubricHash
    const computedRubricHash = typeof proofData.rubric === "string" ? sha256(Buffer.from(proofData.rubric, "utf8")) : "";
    add(
      "rubricHash",
      Boolean(sb.rubricHash && computedRubricHash && computedRubricHash === sb.rubricHash),
      `expected=${sb.rubricHash || "missing"} computed=${computedRubricHash || "missing"}`,
    );

    // 4) model
    add(
      "model",
      Boolean(ap.model && proofData.model && proofData.model === ap.model),
      `expected=${ap.model || "missing"} got=${proofData.model || "missing"}`,
    );

    // 5) llmRequestHash (exact request bytes + binding to model, rubric, and input)
    const reqBytes = typeof proofData.requestB64 === "string" ? Buffer.from(proofData.requestB64, "base64") : null;
    const computedReqHash = reqBytes ? sha256(reqBytes) : "";
    let reqBound = false;
    if (reqBytes) {
      try {
        const reqObj = JSON.parse(reqBytes.toString("utf8"));
        reqBound =
          reqObj.model === ap.model &&
          reqObj.system === proofData.rubric &&
          Array.isArray(reqObj.messages) &&
          reqObj.messages[0]?.content === JSON.stringify(proofData.input);
      } catch {
        reqBound = false;
      }
    }
    add(
      "llmRequestHash",
      Boolean(sb.llmRequestHash && computedReqHash && computedReqHash === sb.llmRequestHash && reqBound),
      `expected=${sb.llmRequestHash || "missing"} computed=${computedReqHash || "missing"} reqBound=${reqBound}`,
    );

    // 6) llmResponseHash (exact response bytes)
    const respBytes = typeof proofData.responseB64 === "string" ? Buffer.from(proofData.responseB64, "base64") : null;
    const computedRespHash = respBytes ? sha256(respBytes) : "";
    add(
      "llmResponseHash",
      Boolean(sb.llmResponseHash && computedRespHash && computedRespHash === sb.llmResponseHash),
      `expected=${sb.llmResponseHash || "missing"} computed=${computedRespHash || "missing"}`,
    );
  }

  return { ok: checks.every((c) => c.ok), checks };
}

async function fetchHcsFromMirror(topicId, seq) {
  const url = `https://testnet.mirrornode.hedera.com/api/v1/topics/${topicId}/messages/${seq}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) return null;
  const body = await res.json();
  if (!body?.message) return null;
  return JSON.parse(Buffer.from(body.message, "base64").toString("utf8"));
}

async function fetchProofFromMirror(topicId, appraisalSeq) {
  const parts = new Map();
  let next = `/api/v1/topics/${topicId}/messages?sequencenumber=gte:${appraisalSeq + 1}&order=asc&limit=100`;
  while (next) {
    const res = await fetch(`https://testnet.mirrornode.hedera.com${next}`, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok) break;
    const body = await res.json();
    for (const m of body.messages || []) {
      try {
        const msg = JSON.parse(Buffer.from(m.message, "base64").toString("utf8"));
        if (msg?.type === "appraisal-proof" && msg.proof?.appraisalSeq === appraisalSeq) {
          const { part, total, data } = msg.proof;
          if (Number.isInteger(part) && Number.isInteger(total) && part >= 1 && part <= total && typeof data === "string" && !parts.has(part)) {
            parts.set(part, { total, data });
          }
        }
      } catch {
        // ignore non-JSON messages
      }
    }
    const firstTotal = parts.size ? parts.values().next().value.total : 0;
    if (firstTotal > 0 && parts.size >= firstTotal) break;
    next = body.links?.next ?? null;
  }
  if (!parts.size) return undefined;
  const total = parts.values().next().value.total;
  if (parts.size !== total) return undefined;
  const joined = [];
  for (let i = 1; i <= total; i++) {
    const chunk = parts.get(i);
    if (!chunk || chunk.total !== total) return undefined;
    joined.push(chunk.data);
  }
  try {
    return JSON.parse(gunzipSync(Buffer.from(joined.join(""), "base64")).toString("utf8"));
  } catch {
    return undefined;
  }
}

async function main() {
  const args = process.argv.slice(2);
  const idArg = args[0];
  if (!idArg || !/^[1-9]\d*$/.test(idArg)) {
    console.error("Usage: node scripts/verify-appraisal.mjs <appraisal-id> [proof-file.json]");
    process.exit(2);
  }
  const id = Number(idArg);
  const filePath = args[1];
  const baseUrl = (process.env.X407_BASE_URL || "https://x407-live.vercel.app").replace(/\/$/, "");
  const topicId = process.env.HCS_TOPIC_ID || "0.0.11747733";

  let hcsRecord = await fetchHcsFromMirror(topicId, id).catch(() => null);
  let apiRecord = null;
  if (!hcsRecord || !filePath) {
    const apiRes = await fetch(`${baseUrl}/api/appraisals/${id}`, { signal: AbortSignal.timeout(10_000) }).catch(() => null);
    if (apiRes?.ok) {
      apiRecord = await apiRes.json();
      hcsRecord ??= apiRecord;
    }
  }

  let proofData = apiRecord?.proofData;
  if (!proofData && !filePath) {
    proofData = await fetchProofFromMirror(topicId, id).catch(() => undefined);
  }
  if (filePath) {
    const parsed = JSON.parse(readFileSync(filePath, "utf8"));
    proofData = parsed.proofData ?? parsed;
  }

  const result = verifyAppraisalBundle(hcsRecord, proofData);
  for (const c of result.checks) {
    console.log(`${c.ok ? "PASS" : "FAIL"} ${c.name}: ${c.detail}`);
  }
  console.log(`OVERALL: ${result.ok ? "PASS" : "FAIL"} (appraisal #${id}, isolation=${hcsRecord?.appraisal?.isolation ?? "unknown"})`);
  process.exit(result.ok ? 0 : 1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
