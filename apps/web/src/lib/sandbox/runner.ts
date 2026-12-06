// Runs a self-contained Node program inside a fresh Sandscale sandbox with no network access,
// and returns its output with SHA-256 hashes of the exact input and output bytes.
// This is an isolated sandbox with hashed I/O, not hardware attestation.
import { createHash } from "node:crypto";
import { Sandscale } from "@sandscale/sdk";

export type SandboxRun = { stdout: string; inputHash: string; outputHash: string; sandboxId: string; runId: string; isolation: "sandscale" };

const sha256 = (data: Buffer | string) => createHash("sha256").update(data).digest("hex");

export type IsolationOptions = {
  /** "allowlist" reaches only the hosts in the organization's egress allowlist, through HTTPS_PROXY. */
  network?: "none" | "allowlist";
  /** Plain environment values handed to the sandbox only; never part of the hashed input. */
  env?: Record<string, string>;
  /** Vault values injected by Sandscale; the caller never sees them. Needs an "inject" grant on the path. */
  vaultEnv?: { name: string; path: string; field: string }[];
};

export async function runIsolated(program: string, input: unknown, opts: IsolationOptions = {}): Promise<SandboxRun> {
  if (!process.env.SANDSCALE_API_KEY) throw new Error("SANDSCALE_API_KEY is not configured");
  const sandscale = new Sandscale();
  const inputBytes = Buffer.from(JSON.stringify(input), "utf8");
  const box = await sandscale.sandboxes.create({
    template: "builtin:node",
    timeoutSeconds: 120,
    network: opts.network ?? "none",
    ...(opts.env ? { env: opts.env } : {}),
    ...(opts.vaultEnv?.length ? { vaultEnv: opts.vaultEnv } : {}),
  });
  const options = { region: box.region };
  try {
    await sandscale.sandboxes.writeFile(box.id, "/workspace/program.js", Buffer.from(program, "utf8"), options);
    await sandscale.sandboxes.writeFile(box.id, "/workspace/input.json", inputBytes, options);
    const run = await sandscale.sandboxes.run(box.id, ["node", "/workspace/program.js"], options);
    if (run.exitCode !== 0 || run.timedOut || run.oomKilled) throw new Error(`Sandbox run failed (exit ${run.exitCode}): ${String(run.stderr ?? "").slice(0, 200)}`);
    if (!run.runId) throw new Error("Sandbox did not return a run ID");
    return { stdout: run.stdout, inputHash: sha256(inputBytes), outputHash: sha256(Buffer.from(run.stdout, "utf8")), sandboxId: box.id, runId: run.runId, isolation: "sandscale" };
  } finally {
    await sandscale.sandboxes.stop(box.id, options).catch(() => undefined);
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
