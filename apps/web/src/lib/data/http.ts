// Shared helpers for route handlers: auth and error mapping.
import { createHmac, timingSafeEqual } from "node:crypto";
import { dataMode } from "./adapters";
import { EngineError } from "./engine";
import { retryRead } from "./retry";

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

function operatorToken() {
  const token = process.env.OPERATOR_TOKEN;
  // Live mode fails closed. Mock mode only touches in-memory stubs.
  if (!token && dataMode() === "live") throw new EngineError("OPERATOR_TOKEN is not configured", 503);
  return token;
}

const bearer = (req: Request) => req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";

export function requireOperator(req: Request) {
  const token = operatorToken();
  if (token && !same(bearer(req), token)) throw new EngineError("Operator token required", 401);
}

/** Stateless per-borrower key handed out at registration. */
export function borrowerKey(label: string) {
  const token = operatorToken();
  return token ? createHmac("sha256", token).update(`borrower:${label}`).digest("hex") : undefined;
}

/** The borrower itself (x-borrower-key) or the operator may borrow under a label. */
export function requireBorrower(req: Request, label: string) {
  const token = operatorToken();
  if (!token) return;
  if (same(bearer(req), token) || same(req.headers.get("x-borrower-key") ?? "", borrowerKey(label)!)) return;
  throw new EngineError("Borrower key required", 401);
}

export async function body(req: Request): Promise<Record<string, unknown>> {
  const text = await req.text();
  if (text.length > 4096) throw new EngineError("Body too large", 413);
  if (!text) return {};
  try {
    const v = JSON.parse(text);
    if (v && typeof v === "object" && !Array.isArray(v)) return v;
  } catch {}
  throw new EngineError("Body must be a JSON object");
}

/** For GET routes that only read: one retry on a flaky upstream before answering 502. */
export const handleRead = (fn: () => Promise<Response | object>) => handle(() => retryRead(fn));

export async function handle(fn: () => Promise<Response | object>) {
  try {
    const out = await fn();
    return out instanceof Response ? out : Response.json(out);
  } catch (e) {
    if (e instanceof EngineError) return Response.json({ error: e.message }, { status: e.status });
    console.error(e);
    return Response.json({ error: "Upstream failure. Check the ledger before retrying." }, { status: 502 });
  }
}
