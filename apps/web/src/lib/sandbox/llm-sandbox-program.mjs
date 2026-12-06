// Deterministic sandbox program written to /workspace/program.js for LLM appraisals.
// Kept as a plain JS string constant so Next.js/SWC minification cannot alter its SHA-256
// between the production server bundle and scripts/verify-appraisal.mjs.
/** @type {string} */
export const APPRAISE_LLM_SANDBOX_PROGRAM = `globalThis.require = require;
const run = function appraiseLlmSandbox(input) {
  const fs = globalThis.require("node:fs");
  const cp = globalThis.require("node:child_process");
  const apiKey = process.env.LLM_API_KEY || "";
  if (!apiKey) throw new Error("LLM_API_KEY missing in sandbox");
  const body = Buffer.from(input.requestBytesB64, "base64");
  fs.writeFileSync("/workspace/llm-req.json", body);
  const raw = cp.execFileSync(
    "curl",
    [
      "-sS",
      "-m",
      "25",
      "--max-redirs",
      "0",
      "--proto",
      "=https",
      "-H",
      \`x-api-key: \${apiKey}\`,
      "-H",
      "anthropic-version: 2023-06-01",
      "-H",
      "content-type: application/json",
      "--data-binary",
      "@/workspace/llm-req.json",
      "-w",
      "\\n%{http_code}",
      "https://api.anthropic.com/v1/messages",
    ],
    { encoding: "utf8", maxBuffer: 1 << 20 },
  );
  const splitAt = raw.lastIndexOf("\\n");
  const status = Number(splitAt >= 0 ? raw.slice(splitAt + 1).trim() : 0);
  const respText = (splitAt >= 0 ? raw.slice(0, splitAt) : raw).split(apiKey).join("[redacted]");
  if (status < 200 || status >= 300) throw new Error(\`LLM HTTP \${status}: \${respText.slice(0, 200)}\`);
  return { status, responseBytesB64: Buffer.from(respText, "utf8").toString("base64") };
};
const input = JSON.parse(require("fs").readFileSync("/workspace/input.json", "utf8"));
process.stdout.write(JSON.stringify(run(input)));
`;
