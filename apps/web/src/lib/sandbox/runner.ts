// Runs a self-contained Node program inside a fresh Sandscale sandbox with no network access,
// and returns its output with SHA-256 hashes of the exact input, program, and output bytes,
// plus an optional Sandscale run receipt fetched from Traces.
// Sandscale run receipt (provider record, Firecracker microVM); not a TEE, no hardware attestation.
import { createHash } from "node:crypto";
import { Sandscale, type Trace, type TraceSpan } from "@sandscale/sdk";

export const SANDSCALE_RECEIPT_NOTE =
  "Sandscale run receipt (provider record, Firecracker microVM); not a TEE, no hardware attestation";

export type SandscaleReceiptFile = {
  path: string;
  sha256?: string;
  sizeBytes?: number;
};

export type SandscaleReceiptSpan = {
  kind: string;
  status: string;
  auditEntryId: string;
  runId?: string;
  exitCode?: number;
  files: SandscaleReceiptFile[];
};

export type SandscaleReceipt = {
  traceId: string;
  runtime?: string;
  isolation?: string;
  workerId?: string;
  region?: string;
  note: string;
  spans: SandscaleReceiptSpan[];
};

export type SandboxRun = {
  stdout: string;
  inputHash: string;
  outputHash: string;
  programHash?: string;
  sandboxId: string;
  runId: string;
  isolation: "sandscale";
  receipt?: SandscaleReceipt | null;
};

const sha256 = (data: Buffer | string) => createHash("sha256").update(data).digest("hex");
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export type IsolationOptions = {
  /** "allowlist" reaches only the hosts in the organization's egress allowlist, through HTTPS_PROXY. */
  network?: "none" | "allowlist";
  /** Plain environment values handed to the sandbox only; never part of the hashed input. */
  env?: Record<string, string>;
  /** Vault values injected by Sandscale; the caller never sees them. Needs an "inject" grant on the path. */
  vaultEnv?: { name: string; path: string; field: string }[];
};

export type SandboxTraceClient = Pick<Sandscale, "sandboxes" | "traces">;

export type SandboxRunDeps = {
  client?: SandboxTraceClient;
  receiptRetries?: number;
  receiptRetryDelayMs?: number;
};

function buildReceiptFromTrace(trace: Trace, sandboxId: string, runId: string, fallbackRegion?: string): SandscaleReceipt | null {
  const boxSpans: TraceSpan[] = (trace.spanList ?? []).filter(
    (s) => !s.box?.sandboxId || s.box.sandboxId === sandboxId,
  );
  if (!boxSpans.length) return null;
  const cmdSpan =
    boxSpans.find((s) => s.command?.runId === runId) ??
    boxSpans.find((s) => s.kind === "command") ??
    boxSpans[0];
  const metaSpan =
    boxSpans.find((s) => s.box?.runtime || s.box?.isolation || s.box?.workerId || s.box?.region) ??
    cmdSpan;
  const region = metaSpan?.box?.region ?? trace.region ?? fallbackRegion;
  return {
    traceId: trace.traceId,
    ...(metaSpan?.box?.runtime ? { runtime: metaSpan.box.runtime } : {}),
    ...(metaSpan?.box?.isolation ? { isolation: metaSpan.box.isolation } : {}),
    ...(metaSpan?.box?.workerId ? { workerId: metaSpan.box.workerId } : {}),
    ...(region ? { region } : {}),
    note: SANDSCALE_RECEIPT_NOTE,
    spans: boxSpans.map((s) => ({
      kind: s.kind,
      status: s.status,
      auditEntryId: s.auditEntryId,
      ...(s.command?.runId ? { runId: s.command.runId } : {}),
      ...(s.command?.exitCode !== undefined ? { exitCode: s.command.exitCode } : {}),
      files: (s.files ?? []).map((f) => ({
        path: f.path,
        ...(f.sha256 ? { sha256: f.sha256 } : {}),
        ...(f.sizeBytes !== undefined ? { sizeBytes: f.sizeBytes } : {}),
      })),
    })),
  };
}

function receiptHasCompleteSpans(receipt: SandscaleReceipt, runId: string): boolean {
  const hasRunSpan = receipt.spans.some((s) => s.runId === runId && s.status !== "unfinished");
  const writtenPaths = new Set(receipt.spans.flatMap((s) => s.files.map((f) => f.path)));
  const hasFiles = writtenPaths.has("/workspace/input.json") && writtenPaths.has("/workspace/program.js");
  return hasRunSpan && hasFiles;
}

export async function fetchSandboxReceipt(
  sandscale: Pick<Sandscale, "traces">,
  opts: { sandboxId: string; runId: string; region?: string; retries?: number; retryDelayMs?: number },
): Promise<SandscaleReceipt | null> {
  const maxRetries = opts.retries ?? 3;
  const delayMs = opts.retryDelayMs ?? 1000;
  let lastReceipt: SandscaleReceipt | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const list = await sandscale.traces.list({
        sandboxId: opts.sandboxId,
        ...(opts.region ? { region: opts.region } : {}),
      });
      const summary =
        list.data?.find((t) => t.sandboxes?.includes(opts.sandboxId)) ?? list.data?.[0];
      if (summary?.traceId) {
        const traceRegion = summary.region ?? opts.region;
        const trace = await sandscale.traces.get(
          summary.traceId,
          traceRegion ? { region: traceRegion } : undefined,
        );
        const candidate = buildReceiptFromTrace(trace, opts.sandboxId, opts.runId, opts.region);
        if (candidate) {
          lastReceipt = candidate;
          if (receiptHasCompleteSpans(candidate, opts.runId)) return candidate;
        }
      }
    } catch {
      // Trace ingestion can lag or fail transiently; never fail the sandbox run for a receipt.
    }
    if (attempt < maxRetries && delayMs > 0) {
      await sleep(delayMs);
    }
  }
  return lastReceipt;
}

export async function runIsolated(
  program: string,
  input: unknown,
  opts: IsolationOptions = {},
  deps: SandboxRunDeps = {},
): Promise<SandboxRun> {
  if (!deps.client && !process.env.SANDSCALE_API_KEY) {
    throw new Error("SANDSCALE_API_KEY is not configured");
  }
  const sandscale = deps.client ?? new Sandscale();
  const programBytes = Buffer.from(program, "utf8");
  const inputBytes = Buffer.from(JSON.stringify(input), "utf8");
  const programHash = sha256(programBytes);
  const inputHash = sha256(inputBytes);
  const box = await sandscale.sandboxes.create({
    template: "builtin:node",
    timeoutSeconds: 120,
    network: opts.network ?? "none",
    ...(opts.env ? { env: opts.env } : {}),
    ...(opts.vaultEnv?.length ? { vaultEnv: opts.vaultEnv } : {}),
  });
  const options = { region: box.region };
  let stopped = false;
  try {
    await sandscale.sandboxes.writeFile(box.id, "/workspace/program.js", programBytes, options);
    await sandscale.sandboxes.writeFile(box.id, "/workspace/input.json", inputBytes, options);
    const run = await sandscale.sandboxes.run(box.id, ["node", "/workspace/program.js"], options);
    if (run.exitCode !== 0 || run.timedOut || run.oomKilled) {
      throw new Error(`Sandbox run failed (exit ${run.exitCode}): ${String(run.stderr ?? "").slice(0, 200)}`);
    }
    if (!run.runId) throw new Error("Sandbox did not return a run ID");
    const outputHash = sha256(Buffer.from(run.stdout, "utf8"));
    await sandscale.sandboxes.stop(box.id, options).catch(() => undefined);
    stopped = true;
    const receipt = await fetchSandboxReceipt(sandscale, {
      sandboxId: box.id,
      runId: run.runId,
      region: box.region,
      retries: deps.receiptRetries,
      retryDelayMs: deps.receiptRetryDelayMs,
    }).catch(() => null);
    return {
      stdout: run.stdout,
      inputHash,
      outputHash,
      programHash,
      sandboxId: box.id,
      runId: run.runId,
      isolation: "sandscale",
      receipt,
    };
  } finally {
    if (!stopped) {
      await sandscale.sandboxes.stop(box.id, options).catch(() => undefined);
    }
  }
}

export async function ensureAllowlistHost(host: string): Promise<{ allowed: boolean; reason?: string }> {
  if (!process.env.SANDSCALE_API_KEY) return { allowed: false, reason: "SANDSCALE_API_KEY is not configured" };
  try {
    const sandscale = new Sandscale();
    const policy = await sandscale.policy.get();
    if (policy.egressAllowlist.includes(host)) return { allowed: true };
    // Policy changes are made by an operator, never by the app at request time.
    return { allowed: false, reason: `${host} is not on the Sandscale egress allowlist` };
  } catch (e) {
    return { allowed: false, reason: e instanceof Error ? e.message : String(e) };
  }
}

/** Wraps a self-contained function `(input) => output` as a program that reads /workspace/input.json. */
export function programFor(fn: (input: never) => unknown): string {
  return `globalThis.require = require;\nconst run = ${fn.toString()};\nconst input = JSON.parse(require("fs").readFileSync("/workspace/input.json", "utf8"));\nprocess.stdout.write(JSON.stringify(run(input)));\n`;
}
