import { Sandscale } from "@sandscale/sdk";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { tmpdir } from "node:os";
import { mkdtemp, rm } from "node:fs/promises";

const dir = dirname(fileURLToPath(import.meta.url));
const repo = resolve(dir, "../..");
const sha256 = (data) => createHash("sha256").update(data).digest("hex");

export async function runOfficer(input) {
  const work = await mkdtemp(resolve(tmpdir(), "x407-officer-"));
  let box;
  const sandscale = new Sandscale();
  try {
    const bundlePath = resolve(work, "officer.mjs");
    execFileSync("bun", ["build", resolve(dir, "officer.ts"), "--target=node", `--outfile=${bundlePath}`], { cwd: repo, stdio: "pipe" });
    const bundle = await readFile(bundlePath);
    const inputBytes = Buffer.from(JSON.stringify(input), "utf8");
    box = await sandscale.sandboxes.create({ template: "builtin:node", timeoutSeconds: 300 });
    const options = { region: box.region };
    await sandscale.sandboxes.writeFile(box.id, "/workspace/officer.mjs", bundle, options);
    await sandscale.sandboxes.writeFile(box.id, "/workspace/input.json", inputBytes, options);
    const run = await sandscale.sandboxes.run(box.id, ["node", "/workspace/officer.mjs"], options);
    if (run.exitCode !== 0 || run.timedOut || run.oomKilled) throw new Error(`Sandbox run failed (exit ${run.exitCode})`);
    if (!run.runId) throw new Error("Sandbox did not return a run ID");
    const proposal = JSON.parse(run.stdout);
    if (!proposal || typeof proposal.limit !== "number" || !Number.isFinite(proposal.limit) || proposal.limit < 0 || typeof proposal.score !== "number" || !Number.isFinite(proposal.score) || proposal.score < 0 || proposal.score > 100 || typeof proposal.reason !== "string" || !proposal.reason.startsWith('source: "rule";')) throw new Error("Invalid sandbox proposal");
    return { proposal, inputHash: sha256(inputBytes), outputHash: sha256(Buffer.from(run.stdout, "utf8")), sandboxId: box.id, runId: run.runId };
  } finally {
    try { if (box) await sandscale.sandboxes.stop(box.id, { region: box.region }); }
    finally { await rm(work, { recursive: true, force: true }); }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) throw new Error("Usage: node scripts/tee/run.mjs path/to/input.json");
  const input = JSON.parse(await readFile(resolve(process.argv[2]), "utf8"));
  console.log(JSON.stringify(await runOfficer(input)));
}
