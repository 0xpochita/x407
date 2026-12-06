// BX price appraiser: validates the request, runs rule or LLM-assisted mode, enforces schema + rule band clamping,
// and records hashes (including rubricHash, model, inputHash, llmRequestHash, llmResponseHash, outputHash)
// plus an optional Sandscale run receipt on HCS.
// Sandscale run receipt (provider record, Firecracker microVM); not a TEE, no hardware attestation. LLM output is advice only.
import { gunzipSync, gzipSync } from "node:zlib";
import { dataMode, getAdapters } from "../data/adapters";
import type { HcsAdapter, HcsRecord } from "../data/contracts";
import { epochsOf, EngineError } from "../data/engine";
import {
  APPRAISAL_LLM_HOST, APPRAISAL_LLM_URL, APPRAISAL_RUBRIC, APPRAISE_LLM_SANDBOX_PROGRAM,
  DEFAULT_LLM_MODEL, LLM_SANDBOX_PROGRAM_HASH, RUBRIC_HASH,
  buildLlmRequestBytes, combineWithRule, parseLlmProposal, sha256Hex,
  type SandboxLlmOutput,
} from "./appraise-llm";
import { appraiseRule, type Appraisal, type AppraisalInput } from "./appraise-rule";
import { ensureAllowlistHost, programFor, runIsolated, type IsolationOptions, type SandboxRun, type SandscaleReceipt } from "./runner";

export type ParsedAppraisalInput = AppraisalInput & { mode?: "rule" | "llm" };

export type AppraisalProofData = {
  rubric: string;
  model: string;
  input: AppraisalInput;
  requestB64: string;
  responseB64: string;
  output: Appraisal;
  programHash?: string;
  sandboxInputHash?: string;
  receipt?: SandscaleReceipt | null;
};

export type AppraisalResult = Appraisal & {
  id: number | null; // HCS sequence number
  mode: "rule" | "llm";
  adviceOnly: true;
  isolation: "sandscale" | "local" | "not isolated";
  isolationReason?: string;
  model?: string;
  clamped?: boolean;
  rubricHash?: string;
  inputHash?: string;
  llmRequestHash?: string;
  llmResponseHash?: string;
  outputHash?: string;
  programHash?: string;
  sandboxId?: string;
  runId?: string;
  receipt?: SandscaleReceipt | null;
  txId?: string;
  proofData?: AppraisalProofData;
};

export type AppraiseDeps = {
  mode?: "live" | "mock";
  hcs?: HcsAdapter;
  model?: string;
  llmApiKey?: string;
  ensureAllowlist?: (host: string) => Promise<{ allowed: boolean; reason?: string }>;
  runSandbox?: (program: string, input: unknown, opts?: IsolationOptions) => Promise<SandboxRun>;
  callLlm?: (requestBytes: Buffer) => Promise<{
    responseBytes: Buffer;
    isolation?: "sandscale" | "not isolated";
    sandboxId?: string;
    runId?: string;
    programHash?: string;
    sandboxInputHash?: string;
    receipt?: SandscaleReceipt | null;
  }>;
};

const appraisalProofs = new Map<number, AppraisalProofData>();
const PROOF_CHUNK_CHARS = 720;

export function clearAppraisalProofCacheForTests() {
  appraisalProofs.clear();
}

async function publishProofChunks(hcs: HcsAdapter, epoch: number, appraisalSeq: number, proofData: AppraisalProofData) {
  const b64 = gzipSync(Buffer.from(JSON.stringify(proofData), "utf8")).toString("base64");
  const total = Math.max(1, Math.ceil(b64.length / PROOF_CHUNK_CHARS));
  for (let i = 0; i < total; i++) {
    const data = b64.slice(i * PROOF_CHUNK_CHARS, (i + 1) * PROOF_CHUNK_CHARS);
    await hcs.publish({
      v: 1,
      type: "appraisal-proof",
      stream: "internal-ledger",
      epoch,
      proof: { appraisalSeq, part: i + 1, total, data },
      ts: new Date().toISOString(),
    });
  }
}

export function reconstructProofFromHcs(records: HcsRecord[], appraisalSeq: number): AppraisalProofData | undefined {
  const parts = new Map<number, { total: number; data: string }>();
  for (const r of records) {
    if (r.type !== "appraisal-proof" || r.proof?.appraisalSeq !== appraisalSeq) continue;
    const { part, total, data } = r.proof;
    if (!Number.isInteger(part) || !Number.isInteger(total) || part < 1 || part > total || typeof data !== "string") continue;
    if (!parts.has(part)) parts.set(part, { total, data });
  }
  if (!parts.size) return undefined;
  const total = parts.values().next().value!.total;
  if (parts.size !== total) return undefined;
  const joined: string[] = [];
  for (let i = 1; i <= total; i++) {
    const chunk = parts.get(i);
    if (!chunk || chunk.total !== total) return undefined;
    joined.push(chunk.data);
  }
  try {
    return JSON.parse(gunzipSync(Buffer.from(joined.join(""), "base64")).toString("utf8")) as AppraisalProofData;
  } catch {
    return undefined;
  }
}

export function parseInput(raw: Record<string, unknown>): ParsedAppraisalInput {
  const asset = (raw.asset ?? {}) as Record<string, unknown>;
  const assetClass = String(asset.assetClass ?? "");
  if (!["A", "B", "C", "D"].includes(assetClass)) throw new EngineError("asset.assetClass must be A, B, C or D", 400);
  const title = String(asset.title ?? "").slice(0, 120);
  const assetType = String(asset.assetType ?? "").slice(0, 60);
  if (!title || !assetType) throw new EngineError("asset.title and asset.assetType are required", 400);
  const ask = raw.askPrice === undefined ? undefined : Number(raw.askPrice);
  if (ask !== undefined && !(ask > 0 && Number.isFinite(ask))) throw new EngineError("askPrice must be a positive number", 400);
  const list = Array.isArray(raw.comparables) ? raw.comparables : [];
  if (list.length > 50) throw new EngineError("At most 50 comparables", 400);
  const comparables = list.map((c) => {
    const o = (c ?? {}) as Record<string, unknown>;
    const price = Number(o.price);
    const ageDays = o.ageDays === undefined ? undefined : Number(o.ageDays);
    if (!(price > 0 && Number.isFinite(price))) throw new EngineError("Each comparable needs a positive price", 400);
    if (ageDays !== undefined && !(ageDays >= 0 && Number.isFinite(ageDays))) throw new EngineError("ageDays must be ≥ 0", 400);
    return ageDays === undefined ? { price } : { price, ageDays };
  });
  let mode: "rule" | "llm" | undefined;
  if (raw.mode !== undefined) {
    if (raw.mode !== "rule" && raw.mode !== "llm") throw new EngineError("mode must be rule or llm", 400);
    mode = raw.mode;
  }
  return {
    asset: { title, assetType, assetClass: assetClass as AppraisalInput["asset"]["assetClass"] },
    ...(ask === undefined ? {} : { askPrice: ask }),
    comparables,
    ...(mode !== undefined ? { mode } : {}),
  };
}

function checkOutput(out: unknown): Appraisal {
  const a = out as Appraisal;
  const num = (n: unknown) => typeof n === "number" && Number.isFinite(n) && n >= 0;
  if (!a || a.version !== "x407-appraiser/1" || !num(a.price) || !num(a.low) || !num(a.high) || !num(a.confidence) || a.confidence > 1 || a.low > a.high || typeof a.reason !== "string" || !["fair", "overpriced", "underpriced", "no-data"].includes(a.verdict))
    throw new EngineError("Invalid appraiser output", 502);
  return a;
}

async function fetchAnthropicDirect(requestBytes: Buffer, apiKey: string): Promise<Buffer> {
  const resp = await fetch(APPRAISAL_LLM_URL, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: new Uint8Array(requestBytes),
    signal: AbortSignal.timeout(25_000),
  });
  const responseBytes = Buffer.from(await resp.arrayBuffer());
  if (!resp.ok) {
    throw new EngineError(`LLM request failed (${resp.status}): ${responseBytes.toString("utf8").slice(0, 200)}`, 502);
  }
  return responseBytes;
}

async function appraiseRuleMode(input: AppraisalInput, deps: AppraiseDeps): Promise<AppraisalResult> {
  const liveMode = (deps.mode ?? dataMode()) === "live";
  if (!liveMode) return { ...appraiseRule(input), id: null, mode: "rule", adviceOnly: true, isolation: "local" };

  let run: SandboxRun;
  try {
    run = await (deps.runSandbox ?? runIsolated)(programFor(appraiseRule), input);
  } catch (e) {
    throw new EngineError(`Sandbox unavailable: ${(e as Error).message}`, 503);
  }
  const result = checkOutput(JSON.parse(run.stdout));
  const hcs = deps.hcs ?? getAdapters().hcs;
  const records = await hcs.read();
  const sandbox = { inputHash: run.inputHash, outputHash: run.outputHash, sandboxId: run.sandboxId, runId: run.runId };
  const res = await hcs.publish({
    v: 1,
    type: "appraisal",
    stream: "internal-ledger",
    epoch: epochsOf(records).current,
    appraisal: { price: result.price, low: result.low, high: result.high, confidence: result.confidence, verdict: result.verdict, assetClass: input.asset.assetClass, mode: "rule", isolation: "sandscale" },
    sandbox,
    reason: result.reason.slice(0, 300),
    ts: new Date().toISOString(),
  });
  return {
    ...result,
    id: res.sequenceNumber,
    mode: "rule",
    adviceOnly: true,
    isolation: run.isolation,
    ...sandbox,
    ...(run.programHash ? { programHash: run.programHash } : {}),
    ...(run.receipt !== undefined ? { receipt: run.receipt } : {}),
    txId: res.txId,
  };
}

async function appraiseLlmMode(input: AppraisalInput, deps: AppraiseDeps): Promise<AppraisalResult> {
  const liveMode = (deps.mode ?? dataMode()) === "live";
  const rule = appraiseRule(input);
  const model = deps.model ?? (process.env.LLM_MODEL || DEFAULT_LLM_MODEL);
  const inputBytes = Buffer.from(JSON.stringify(input), "utf8");
  const inputHash = sha256Hex(inputBytes);
  const rubricHash = RUBRIC_HASH;
  const requestBytes = buildLlmRequestBytes(input, model);
  const llmRequestHash = sha256Hex(requestBytes);

  let responseBytes: Buffer;
  let isolation: "sandscale" | "not isolated" = "not isolated";
  let isolationReason: string | undefined;
  let sandboxId = "server";
  let runId = "not-isolated";
  let programHash: string | undefined;
  let sandboxInputHash: string | undefined;
  let receipt: SandscaleReceipt | null | undefined;

  if (deps.callLlm) {
    const mocked = await deps.callLlm(requestBytes);
    responseBytes = mocked.responseBytes;
    isolation = mocked.isolation ?? "not isolated";
    sandboxId = mocked.sandboxId ?? (isolation === "sandscale" ? "sb-mock" : "server");
    runId = mocked.runId ?? (isolation === "sandscale" ? "run-mock" : "not-isolated");
    programHash = mocked.programHash;
    sandboxInputHash = mocked.sandboxInputHash;
    receipt = mocked.receipt;
  } else {
    const apiKey = deps.llmApiKey ?? process.env.LLM_API_KEY;
    if (!apiKey) throw new EngineError("LLM_API_KEY is not configured", 503);

    let ranInSandbox = false;
    if (liveMode && process.env.SANDSCALE_API_KEY) {
      const allow = await (deps.ensureAllowlist ?? ensureAllowlistHost)(APPRAISAL_LLM_HOST);
      if (allow.allowed) {
        try {
          const run = await (deps.runSandbox ?? runIsolated)(
            APPRAISE_LLM_SANDBOX_PROGRAM,
            { requestBytesB64: requestBytes.toString("base64") },
            { network: "allowlist", env: { LLM_API_KEY: apiKey } },
          );
          const out = JSON.parse(run.stdout) as SandboxLlmOutput;
          responseBytes = Buffer.from(out.responseBytesB64, "base64");
          isolation = "sandscale";
          sandboxId = run.sandboxId;
          runId = run.runId;
          programHash = run.programHash ?? LLM_SANDBOX_PROGRAM_HASH;
          sandboxInputHash = run.inputHash;
          receipt = run.receipt ?? null;
          ranInSandbox = true;
        } catch (e) {
          isolationReason = `Sandscale allowlist execution failed (${e instanceof Error ? e.message : String(e)}); ran on server (not isolated)`;
        }
      } else {
        isolationReason = `Sandscale egressAllowlist could not include ${APPRAISAL_LLM_HOST} (${allow.reason ?? "denied"}); ran on server (not isolated)`;
      }
    } else {
      isolationReason = liveMode
        ? "SANDSCALE_API_KEY is not configured; ran on server (not isolated)"
        : "Mock/local mode; ran outside Sandscale (not isolated)";
    }

    if (!ranInSandbox) {
      responseBytes = await fetchAnthropicDirect(requestBytes, apiKey);
    }
  }

  const llmResponseHash = sha256Hex(responseBytes!);
  let proposal;
  try {
    proposal = parseLlmProposal(responseBytes!);
  } catch (e) {
    throw new EngineError(`Invalid LLM appraisal output: ${(e as Error).message}`, 502);
  }
  const { appraisal, clamped } = combineWithRule(input, rule, proposal);
  const outputHash = sha256Hex(Buffer.from(JSON.stringify(appraisal), "utf8"));
  const proofData: AppraisalProofData = {
    rubric: APPRAISAL_RUBRIC,
    model,
    input,
    requestB64: requestBytes.toString("base64"),
    responseB64: responseBytes!.toString("base64"),
    output: appraisal,
    ...(programHash ? { programHash } : {}),
    ...(sandboxInputHash ? { sandboxInputHash } : {}),
    ...(receipt !== undefined ? { receipt } : {}),
  };

  let id: number | null = null;
  let txId: string | undefined;
  if (liveMode || deps.hcs) {
    const hcs = deps.hcs ?? getAdapters().hcs;
    const records = await hcs.read();
    const epoch = epochsOf(records).current;
    const sandbox = { inputHash, outputHash, rubricHash, llmRequestHash, llmResponseHash, sandboxId, runId };
    const res = await hcs.publish({
      v: 1,
      type: "appraisal",
      stream: "internal-ledger",
      epoch,
      appraisal: {
        price: appraisal.price,
        low: appraisal.low,
        high: appraisal.high,
        confidence: appraisal.confidence,
        verdict: appraisal.verdict,
        assetClass: input.asset.assetClass,
        mode: "llm",
        model,
        clamped,
        isolation,
      },
      sandbox,
      reason: appraisal.reason.slice(0, 100),
      ts: new Date().toISOString(),
    });
    id = res.sequenceNumber;
    txId = res.txId;
    await publishProofChunks(hcs, epoch, id, proofData);
    appraisalProofs.set(id, proofData);
  }

  return {
    ...appraisal,
    id,
    mode: "llm",
    adviceOnly: true,
    isolation,
    ...(isolationReason && { isolationReason }),
    model,
    clamped,
    rubricHash,
    inputHash,
    llmRequestHash,
    llmResponseHash,
    outputHash,
    ...(programHash ? { programHash } : {}),
    sandboxId,
    runId,
    ...(receipt !== undefined ? { receipt } : {}),
    ...(txId && { txId }),
    proofData,
  };
}

export async function appraise(input: ParsedAppraisalInput, deps: AppraiseDeps = {}): Promise<AppraisalResult> {
  const { mode, ...ruleInput } = input;
  if (mode === "llm") return appraiseLlmMode(ruleInput, deps);
  return appraiseRuleMode(ruleInput, deps);
}

export async function getAppraisal(id: number, deps: { hcs?: HcsAdapter } = {}): Promise<HcsRecord & { proofData?: AppraisalProofData }> {
  if (!Number.isInteger(id) || id < 1) throw new EngineError("Invalid appraisal id", 400);
  const records = await (deps.hcs ?? getAdapters().hcs).read();
  const found = records.find((r) => r.sequenceNumber === id && r.type === "appraisal");
  if (!found) throw new EngineError("Appraisal not found", 404);
  const proofData = appraisalProofs.get(id) ?? reconstructProofFromHcs(records, id);
  if (proofData) appraisalProofs.set(id, proofData);
  return proofData ? { ...found, proofData } : found;
}
