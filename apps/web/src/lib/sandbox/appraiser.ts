// BX price appraiser: validates the request, runs the rule in an isolated sandbox (live)
// or in-process (mock), checks the output, and records hashes on HCS.
import { dataMode, getAdapters } from "../data/adapters";
import type { HcsRecord } from "../data/contracts";
import { epochsOf, EngineError } from "../data/engine";
import { appraiseRule, type Appraisal, type AppraisalInput } from "./appraise-rule";
import { programFor, runIsolated } from "./runner";

export type AppraisalResult = Appraisal & {
  id: number | null; // HCS sequence number
  isolation: "sandscale" | "local";
  inputHash?: string;
  outputHash?: string;
  sandboxId?: string;
  runId?: string;
  txId?: string;
};

export function parseInput(raw: Record<string, unknown>): AppraisalInput {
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
  return { asset: { title, assetType, assetClass: assetClass as AppraisalInput["asset"]["assetClass"] }, ...(ask === undefined ? {} : { askPrice: ask }), comparables };
}

function checkOutput(out: unknown): Appraisal {
  const a = out as Appraisal;
  const num = (n: unknown) => typeof n === "number" && Number.isFinite(n) && n >= 0;
  if (!a || a.version !== "x407-appraiser/1" || !num(a.price) || !num(a.low) || !num(a.high) || !num(a.confidence) || a.confidence > 1 || a.low > a.high || typeof a.reason !== "string" || !["fair", "overpriced", "underpriced", "no-data"].includes(a.verdict))
    throw new EngineError("Invalid appraiser output", 502);
  return a;
}

export async function appraise(input: AppraisalInput): Promise<AppraisalResult> {
  if (dataMode() !== "live") return { ...appraiseRule(input), id: null, isolation: "local" };

  let run;
  try {
    run = await runIsolated(programFor(appraiseRule), input);
  } catch (e) {
    throw new EngineError(`Sandbox unavailable: ${(e as Error).message}`, 503);
  }
  const result = checkOutput(JSON.parse(run.stdout));
  const { hcs } = getAdapters();
  const records = await hcs.read();
  const sandbox = { inputHash: run.inputHash, outputHash: run.outputHash, sandboxId: run.sandboxId, runId: run.runId };
  const res = await hcs.publish({
    v: 1,
    type: "appraisal",
    stream: "internal-ledger",
    epoch: epochsOf(records).current,
    appraisal: { price: result.price, low: result.low, high: result.high, confidence: result.confidence, verdict: result.verdict, assetClass: input.asset.assetClass },
    sandbox,
    reason: result.reason.slice(0, 300),
    ts: new Date().toISOString(),
  });
  return { ...result, id: res.sequenceNumber, isolation: run.isolation, ...sandbox, txId: res.txId };
}

export async function getAppraisal(id: number): Promise<HcsRecord> {
  if (!Number.isInteger(id) || id < 1) throw new EngineError("Invalid appraisal id", 400);
  const found = (await getAdapters().hcs.read()).find((r) => r.sequenceNumber === id && r.type === "appraisal");
  if (!found) throw new EngineError("Appraisal not found", 404);
  return found;
}
