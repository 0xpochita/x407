import { checkCircleVoucher, circleAbi, type Voucher } from "@x407/sdk/barter";
import { createPublicClient, createWalletClient, defineChain, http, isAddress, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { parseKey } from "./hedera";
import { EngineError } from "./engine";
import { invalidateSnapshot } from "./snapshot-cache";

const chain = defineChain({ id: 296, name: "Hedera testnet", nativeCurrency: { name: "HBAR", symbol: "HBAR", decimals: 18 }, rpcUrls: { default: { http: ["https://testnet.hashio.io/api"] } }, testnet: true });
const rpc = () => process.env.HEDERA_RPC_URL?.trim() || "https://testnet.hashio.io/api";
export function circleAddress(): Address {
  const value = process.env.X407_CIRCLE_ADDRESS;
  if (!value || !isAddress(value)) throw new EngineError("X407_CIRCLE_ADDRESS is not configured", 503);
  return value;
}
export const publicClient = () => createPublicClient({ chain, transport: http(rpc()) });

const inFlight = new Set<string>();
export function checkedGasLimit(estimated: bigint, configured = process.env.X407_SETTLE_GAS_LIMIT): bigint {
  const cap = configured === undefined ? 500_000n : /^[1-9]\d*$/.test(configured) ? BigInt(configured) : 0n;
  if (cap < 21_000n || cap > 2_000_000n || estimated <= 0n || estimated > cap) throw new EngineError("Settlement gas exceeds configured cap", 503);
  return estimated;
}
const voucherId = (circle: Address, v: Voucher) =>
  `${circle.toLowerCase()}:${v.epoch}:${v.debtor.toLowerCase()}:${v.creditor.toLowerCase()}:${v.cumulative}:${v.nonce}`;

export type CreditDeps = {
  client?: ReturnType<typeof publicClient>;
  circle?: Address;
  check?: typeof checkCircleVoucher;
  register?: (circle: Address, voucher: Voucher, signature: Hex) => Promise<{ hash: Hex; ok: boolean }>;
};

export function unwrapVoucherPayload(raw: unknown): unknown {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
  const outer = raw as Record<string, unknown>;
  if (!outer.payload || typeof outer.payload !== "object" || Array.isArray(outer.payload)) return raw;
  const inner = outer.payload as Record<string, unknown>;
  const accepted = outer.accepted && typeof outer.accepted === "object" && !Array.isArray(outer.accepted)
    ? (outer.accepted as Record<string, unknown>)
    : undefined;
  if (outer.x402Version !== undefined && outer.x402Version !== 2) return raw;
  if (accepted?.scheme !== undefined && accepted.scheme !== "x407-credit") return raw;
  if (accepted?.network !== undefined && accepted.network !== "eip155:296") return raw;
  return {
    x402Version: outer.x402Version,
    scheme: accepted?.scheme ?? outer.scheme,
    network: accepted?.network ?? outer.network,
    ...inner,
  };
}

function input(body: Record<string, unknown>, circleOverride?: Address) {
  const r = body.paymentRequirements;
  if (!r || typeof r !== "object" || Array.isArray(r)) throw new EngineError("Invalid payment requirements", 400);
  const req = r as Record<string, unknown>;
  if (req.scheme !== "x407-credit" || req.network !== "eip155:296" || typeof req.amount !== "string" || !/^[1-9]\d{0,77}$/.test(req.amount) || typeof req.payTo !== "string" || !isAddress(req.payTo) || typeof req.asset !== "string" || !isAddress(req.asset)) throw new EngineError("Invalid credit requirements", 400);
  return { payment: unwrapVoucherPayload(body.paymentPayload), terms: { circle: circleOverride ?? circleAddress(), seller: req.payTo, token: req.asset, amount: req.amount, resource: "https://x407.invalid/" } };
}
export async function verifyCredit(body: Record<string, unknown>, deps: CreditDeps = {}) {
  const { payment, terms } = input(body, deps.circle);
  const check = deps.check ?? checkCircleVoucher;
  const result = await check(deps.client ?? publicClient(), payment, terms);
  if (!result.ok) return { isValid: false, invalidReason: result.reason };
  // Guard is checked/taken only after the voucher is verified valid.
  const id = voucherId(result.circle, result.voucher);
  if (inFlight.has(id)) throw new EngineError("voucher_in_flight", 409);
  return { isValid: true };
}
export async function settleCredit(body: Record<string, unknown>, deps: CreditDeps = {}) {
  const { payment, terms } = input(body, deps.circle);
  let register = deps.register;
  let client = deps.client;
  if (!register) {
    const raw = process.env.HEDERA_PRIVATE_KEY;
    if (!raw) throw new Error("Relayer key not configured");
    const key = parseKey(raw).toStringRaw().replace(/^0x/, "");
    const account = privateKeyToAccount(`0x${key}` as Hex);
    const wallet = createWalletClient({ account, chain, transport: http(rpc()) });
    client ??= publicClient();
    register = async (circle, voucher, signature) => {
      const args = [voucher, signature] as const;
      const estimated = await client!.estimateContractGas({ account, address: circle, abi: circleAbi, functionName: "registerVoucher", args });
      const gas = checkedGasLimit(estimated);
      const hash = await wallet.writeContract({ address: circle, abi: circleAbi, functionName: "registerVoucher", args, gas });
      invalidateSnapshot(); // circle state changed
      const receipt = await client!.waitForTransactionReceipt({ hash });
      return { hash, ok: receipt.status === "success" };
    };
  }
  client ??= publicClient();
  const check = deps.check ?? checkCircleVoucher;
  const result = await check(client, payment, terms);
  if (!result.ok) return { success: false, errorReason: result.reason };
  const id = voucherId(result.circle, result.voucher);
  if (inFlight.has(id)) throw new EngineError("voucher_in_flight", 409);
  inFlight.add(id);
  try {
    const res = await register(result.circle, result.voucher, result.signature);
    return res.ok ? { success: true, transaction: res.hash, network: "eip155:296" } : { success: false, transaction: res.hash, errorReason: "registration reverted" };
  } finally {
    inFlight.delete(id);
  }
}
export async function headroom(address: Address) {
  const client = publicClient();
  if (await client.getChainId() !== 296) throw new Error("Unexpected RPC chain");
  const result = await client.readContract({ address: circleAddress(), abi: circleAbi, functionName: "headroom", args: [address] });
  return { address, headroom: result.toString(), unit: "MockUSD base units", decimals: 6 };
}

/** The external facilitator remains authoritative for the separate exact HBAR scheme. */
export async function proxyExact(path: "verify" | "settle", body: Record<string, unknown>) {
  const req = body.paymentRequirements as Record<string, unknown> | undefined;
  if (!req || req.scheme !== "exact" || req.network !== "hedera:testnet" || req.asset !== "0.0.0") throw new EngineError("Unsupported exact payment", 400);
  const root = process.env.X402_FACILITATOR_URL ?? "https://api.testnet.blocky402.com";
  const response = await fetch(new URL(`/${path}`, root), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15_000) });
  return Response.json(await response.json(), { status: response.status });
}
