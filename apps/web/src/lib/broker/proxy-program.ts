// Class C access broker: the upstream call made inside the isolated sandbox. Self-contained on purpose
// (its source is shipped into the sandbox). The secret arrives as UPSTREAM_SECRET in the sandbox
// environment only; it is not part of the hashed input and is scrubbed from the output.

export type ProxyInput = { url: string; method: "GET" | "POST"; header: string; body?: string; maxBytes: number };
export type ProxyOutput = { status: number; contentType: string; body: string; truncated: boolean };

export function proxyCall(input: ProxyInput): ProxyOutput {
  const req = (globalThis as unknown as { require: (m: string) => { execFileSync: (cmd: string, args: string[], o: object) => string } }).require("node:child_process");
  const secret = process.env.UPSTREAM_SECRET || "";
  if (!secret) throw new Error("UPSTREAM_SECRET missing in sandbox");
  if (!/^https:\/\//.test(input.url)) throw new Error("https only");
  // Never follow redirects (the secret must stay on the exact grant host) and restrict to HTTPS.
  const args = ["-sS", "-m", "15", "--max-redirs", "0", "--proto", "=https", "-X", input.method, "-H", input.header + ": " + secret, "-H", "accept: application/json"];
  if (input.method === "POST" && typeof input.body === "string") args.push("-H", "content-type: application/json", "--data-binary", input.body);
  args.push("-w", "\n%{http_code}\n%{content_type}", input.url);
  // curl follows HTTPS_PROXY, the sandbox's only route out (egress allowlist).
  const raw = req.execFileSync("curl", args, { encoding: "utf8", maxBuffer: 1 << 20 });
  const lines = raw.split("\n");
  const contentType = lines.pop() || "";
  const status = Number(lines.pop() || 0);
  let body = lines.join("\n").split(secret).join("[redacted]");
  const truncated = body.length > input.maxBytes;
  if (truncated) body = body.slice(0, input.maxBytes);
  return { status, contentType, body, truncated };
}
