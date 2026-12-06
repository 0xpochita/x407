// BF8 class C access broker: a buyer pays per call with an x407-credit voucher; the call to the
// provider runs inside an isolated sandbox that alone receives the provider's single secret.
// Settlement happens only after the provider answered with success. Each call is logged on HCS.
import { isAddress, isAddressEqual, keccak256, parseAbi, toHex, type Address } from "viem";
import { dataMode, getAdapters } from "../data/adapters";
import type { HcsAdapter } from "../data/contracts";
import { circleAddress, publicClient, settleCredit, verifyCredit } from "../data/barter-x402";
import { epochsOf, EngineError } from "../data/engine";
import { programFor, runIsolated, type IsolationOptions, type SandboxRun } from "../sandbox/runner";
import { proxyCall, type ProxyOutput } from "./proxy-program";

export type GrantTerms = {
  grantId: number;
  grantor: Address; // receives the per-call voucher; owner of the on-chain grant
  upstream: string; // https base URL of the provider (its host must be in the sandbox egress allowlist)
  scope: string; // path prefix the buyer may call, e.g. "/premium/"
  pricePerCall: string; // token base units (6 decimals)
  quotaPerEpoch: number;
  header: string; // header that carries the secret to the provider
  secretEnv?: string; // server env holding the secret (fallback when vault injection is not granted)
  vaultPath?: string; // Sandscale vault path, e.g. "secret/data/x407/broker/demo"
  vaultField?: string;
};

const CLASS_C = 3; // IAccessGrantRegistry.AccessClass: None, A, B, C, D
const registryAbi = parseAbi(["function grants(uint256 grantId) view returns ((address owner, uint8 class, bytes32 assetRef, bytes32 termsHash, string uri, bool active))"]);
const circleTokenAbi = parseAbi(["function token() view returns (address)"]);

export function loadGrants(raw = process.env.X407_BROKER_GRANTS): GrantTerms[] {
  if (!raw) return [];
  const list = JSON.parse(raw) as GrantTerms[];
  for (const g of list) {
    if (!Number.isInteger(g.grantId) || g.grantId < 0 || !isAddress(g.grantor) || !/^https:\/\/[^/]+/.test(g.upstream) || !g.scope.startsWith("/") || !/^[1-9]\d{0,30}$/.test(g.pricePerCall) || !(g.quotaPerEpoch > 0) || !/^[a-z0-9-]+$/i.test(g.header))
      throw new EngineError(`Invalid broker grant ${g.grantId}`, 500);
    if (!g.secretEnv && !g.vaultPath) throw new EngineError(`Grant ${g.grantId} has no secret source`, 500);
  }
  return list;
}

/** The public part of the terms; its hash is what the grantor registers on-chain. Secret references are excluded. */
export function publicTerms(g: GrantTerms) {
  return { grantId: g.grantId, class: "C", grantor: g.grantor.toLowerCase(), upstream: g.upstream, scope: g.scope, pricePerCall: g.pricePerCall, quotaPerEpoch: g.quotaPerEpoch, header: g.header };
}
export const termsHash = (g: GrantTerms) => keccak256(toHex(JSON.stringify(publicTerms(g))));

/** Joins the requested path segments under the grant's scope; refuses traversal and other hosts. */
export function resolveUrl(g: GrantTerms, segments: string[], search = ""): { path: string; url: string } {
  if (!segments.length || segments.some((s) => !s || s === "." || s === ".." || /[\\\s]/.test(s))) throw new EngineError("Invalid path", 400);
  const path = "/" + segments.map(encodeURIComponent).join("/");
  if (!path.startsWith(g.scope)) throw new EngineError("Path outside the grant scope", 403);
  const base = g.upstream.replace(/\/$/, "");
  const url = new URL(base + path + search);
  if (url.host !== new URL(base).host) throw new EngineError("Host outside the grant", 403);
  return { path, url: url.toString() };
}

async function checkGrantOnChain(g: GrantTerms) {
  const registry = process.env.X407_GRANT_REGISTRY;
  if (!registry || !isAddress(registry)) throw new EngineError("X407_GRANT_REGISTRY is not configured", 503);
  const grant = await publicClient().readContract({ address: registry, abi: registryAbi, functionName: "grants", args: [BigInt(g.grantId)] });
  if (!grant.active || grant.class !== CLASS_C || !isAddressEqual(grant.owner, g.grantor) || grant.termsHash.toLowerCase() !== termsHash(g).toLowerCase())
    throw new EngineError("Grant is not an active class C grant with these terms", 403);
}

async function tokenAddress(): Promise<Address> {
  const env = process.env.X407_TOKEN_ADDRESS;
  if (env && isAddress(env)) return env;
  return publicClient().readContract({ address: circleAddress(), abi: circleTokenAbi, functionName: "token" });
}

const b64 = (v: unknown) => Buffer.from(JSON.stringify(v), "utf8").toString("base64");

function secretSource(g: GrantTerms): { opts: IsolationOptions; source: "vault" | "server-env" } {
  if (g.vaultPath) return { opts: { network: "allowlist", vaultEnv: [{ name: "UPSTREAM_SECRET", path: g.vaultPath, field: g.vaultField ?? "api_key" }] }, source: "vault" };
  const value = process.env[g.secretEnv!];
  if (!value) throw new EngineError("Grant secret is not configured", 503);
  return { opts: { network: "allowlist", env: { UPSTREAM_SECRET: value } }, source: "server-env" };
}

const inFlightVouchers = new Set<string>();
const reservedQuota = new Map<string, number>();

function voucherKey(payload: unknown): string {
  if (payload && typeof payload === "object" && !Array.isArray(payload)) {
    const outer = payload as Record<string, unknown>;
    const p = outer.payload && typeof outer.payload === "object" && !Array.isArray(outer.payload)
      ? (outer.payload as Record<string, unknown>)
      : outer;
    const v = p.voucher as Record<string, unknown> | undefined;
    const circle = p.circle ?? outer.circle;
    if (typeof circle === "string" && v && typeof v === "object") {
      return `${circle.toLowerCase()}:${String(v.epoch)}:${String(v.debtor).toLowerCase()}:${String(v.creditor).toLowerCase()}:${String(v.cumulative)}:${String(v.nonce)}`;
    }
  }
  return keccak256(toHex(JSON.stringify(payload ?? null)));
}

export type BrokerDeps = {
  mode?: "live" | "mock";
  grants?: GrantTerms[];
  checkGrant?: (g: GrantTerms) => Promise<void>;
  token?: () => Promise<Address>;
  circle?: () => Address;
  hcs?: HcsAdapter;
  verify?: (b: Record<string, unknown>) => Promise<{ isValid: boolean; invalidReason?: string }>;
  settle?: (b: Record<string, unknown>) => Promise<{ success: boolean; transaction?: string; errorReason?: string }>;
  run?: (program: string, input: unknown, opts: IsolationOptions) => Promise<SandboxRun>;
  secret?: (g: GrantTerms) => { opts: IsolationOptions; source: "vault" | "server-env" };
};

export async function brokerCall(req: Request, grantId: number, segments: string[], deps: BrokerDeps = {}): Promise<Response> {
  if ((deps.mode ?? dataMode()) !== "live") throw new EngineError("The access broker runs in live mode only", 503);
  const grant = (deps.grants ?? loadGrants()).find((g) => g.grantId === grantId);
  if (!grant) throw new EngineError("Unknown grant", 404);
  const method = req.method === "POST" ? "POST" : "GET";
  const { path, url } = resolveUrl(grant, segments, new URL(req.url).search);
  await (deps.checkGrant ?? checkGrantOnChain)(grant);

  const hcs = deps.hcs ?? getAdapters().hcs;
  const records = await hcs.read();
  const epoch = epochsOf(records).current;
  const qKey = `${grant.grantId}:${epoch}`;
  const used = records.filter((r) => r.type === "access" && r.access?.grantId === grant.grantId && r.epoch === epoch).length;

  const requirements = {
    scheme: "x407-credit",
    network: "eip155:296",
    amount: grant.pricePerCall,
    payTo: grant.grantor,
    asset: await (deps.token ?? tokenAddress)(),
    resource: url,
    maxTimeoutSeconds: 120,
    extra: { grantId: grant.grantId, class: "C", termsHash: termsHash(grant), circle: (deps.circle ?? circleAddress)() },
  };
  const required = { x402Version: 2, error: "payment required", accepts: [requirements] };
  const header = req.headers.get("payment-signature") ?? req.headers.get("x-payment");
  if (!header) {
    if (used + (reservedQuota.get(qKey) ?? 0) >= grant.quotaPerEpoch) throw new EngineError("Grant quota for this epoch is used up", 429);
    return Response.json(required, { status: 402, headers: { "PAYMENT-REQUIRED": b64(required) } });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(Buffer.from(header, "base64").toString("utf8"));
  } catch {
    return Response.json({ ...required, error: "unreadable payment" }, { status: 402, headers: { "PAYMENT-REQUIRED": b64(required) } });
  }

  const vKey = voucherKey(payload);
  if (inFlightVouchers.has(vKey)) throw new EngineError("voucher_in_flight", 409);
  inFlightVouchers.add(vKey);
  let quotaReserved = false;
  try {
    if (used + (reservedQuota.get(qKey) ?? 0) >= grant.quotaPerEpoch) throw new EngineError("Grant quota for this epoch is used up", 429);
    const check = await (deps.verify ?? verifyCredit)({ paymentPayload: payload, paymentRequirements: requirements });
    if (!check.isValid) return Response.json({ ...required, error: check.invalidReason ?? "invalid payment" }, { status: 402, headers: { "PAYMENT-REQUIRED": b64(required) } });

    // Take the quota slot synchronously BEFORE the upstream call; release on failure or after HCS records it.
    const latestRecords = await hcs.read();
    const latestUsed = latestRecords.filter((r) => r.type === "access" && r.access?.grantId === grant.grantId && r.epoch === epoch).length;
    const curReserved = reservedQuota.get(qKey) ?? 0;
    if (latestUsed + curReserved >= grant.quotaPerEpoch) throw new EngineError("Grant quota for this epoch is used up", 429);
    reservedQuota.set(qKey, curReserved + 1);
    quotaReserved = true;

    const body = method === "POST" ? (await req.text()).slice(0, 4096) : undefined;
    const { opts, source } = (deps.secret ?? secretSource)(grant);
    let run;
    try {
      run = await (deps.run ?? runIsolated)(programFor(proxyCall), { url, method, header: grant.header, ...(body ? { body } : {}), maxBytes: 8192 }, opts);
    } catch (e) {
      throw new EngineError(`Broker sandbox failed: ${(e as Error).message}`, 502);
    }
    const out = JSON.parse(run.stdout) as ProxyOutput;
    // The buyer pays only for a successful answer.
    if (out.status < 200 || out.status >= 300) return Response.json({ error: "provider did not answer with success", upstreamStatus: out.status }, { status: 502 });

    const settled = await (deps.settle ?? settleCredit)({ paymentPayload: payload, paymentRequirements: requirements });
    if (!settled.success) return Response.json({ ...required, error: settled.errorReason ?? "settlement failed" }, { status: 402, headers: { "PAYMENT-REQUIRED": b64(required) } });

    const logged = await hcs.publish({
      v: 1,
      type: "access",
      stream: "internal-ledger",
      epoch,
      access: { grantId: grant.grantId, class: "C", path, upstreamStatus: out.status, amount: grant.pricePerCall, settleTx: settled.transaction, secretSource: source },
      sandbox: { inputHash: run.inputHash, outputHash: run.outputHash, sandboxId: run.sandboxId, runId: run.runId },
      ts: new Date().toISOString(),
    });
    return new Response(out.body, {
      status: 200,
      headers: {
        "content-type": out.contentType || "application/json",
        "PAYMENT-RESPONSE": b64({ success: true, transaction: settled.transaction, network: "eip155:296" }),
        "x-x407-hcs-seq": String(logged.sequenceNumber),
        "x-x407-sandbox-run": run.runId,
      },
    });
  } finally {
    if (quotaReserved) {
      const left = (reservedQuota.get(qKey) ?? 1) - 1;
      if (left > 0) reservedQuota.set(qKey, left);
      else reservedQuota.delete(qKey);
    }
    inFlightVouchers.delete(vKey);
  }
}
