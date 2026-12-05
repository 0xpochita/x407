import {
  BaseError,
  ContractFunctionRevertedError,
  concat,
  createPublicClient,
  createWalletClient,
  decodeAbiParameters,
  decodeFunctionResult,
  encodeFunctionData,
  hexToBytes,
  http,
  isAddressEqual,
  namehash,
  parseAbi,
  parseAbiItem,
  recoverTypedDataAddress,
  size,
  toHex,
  zeroAddress,
  type Address,
  type Chain,
  type Hex,
  type PublicClient,
  type Transport,
  type WalletClient,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { normalize, packetToBytes } from "viem/ens";
import { mainnet, sepolia } from "viem/chains";
import type { CreditRecord, EnsAdapter } from "./contracts";
import type { Listing, Status } from "../mock";

export const KEYS = {
  limit: "credit.limit",
  score: "credit.score",
  status: "credit.status",
  hederaAccount: "hedera.account",
  endpointWeb: "agent-endpoint[web]",
  endpointMcp: "agent-endpoint[mcp]",
  endpointA2a: "agent-endpoint[a2a]",
  context: "agent-context",
  offer: "x407.offer",
  want: "x407.want",
  paymentPreference: "payment-preference",
} as const;

export const CREDIT_KEYS = [KEYS.limit, KEYS.score, KEYS.status] as const;

export const ALL_RECORD_KEYS = [
  KEYS.limit,
  KEYS.score,
  KEYS.status,
  KEYS.hederaAccount,
  KEYS.endpointWeb,
  KEYS.context,
  KEYS.offer,
  KEYS.want,
] as const;

export const UNIVERSAL_RESOLVER_ABI = parseAbi([
  "error ResolverNotFound(bytes name)",
  "error ResolverNotContract(bytes name, address resolver)",
  "error UnsupportedResolverProfile(bytes4 selector)",
  "error ResolverError(bytes errorData)",
  "error HttpError(uint16 status, string message)",
  "function resolve(bytes name, bytes data) view returns (bytes result, address resolver)",
  "function multicall(bytes[] data) returns (bytes[] results)",
  "function text(bytes32 node, string key) view returns (string)",
  "function data(bytes32 node, string key) view returns (bytes)",
]);

export const PERMISSIONED_RESOLVER_ABI = parseAbi([
  "error EACUnauthorizedAccountRoles(uint256 resource, uint256 roleBitmap, address account)",
  "function setText(bytes name, string key, string value)",
  "function setData(bytes name, string key, bytes value)",
  "function setAddr(bytes name, uint256 coinType, bytes a)",
  "function multicall(bytes[] data) returns (bytes[] results)",
  "function grantSetterRoles(bytes setter, address account) returns (bool)",
  "function hasRoles(uint256 resource, uint256 roleBitmap, address account) view returns (bool)",
  "function revokeRoles(uint256 resource, uint256 roleBitmap, address account) view returns (bool)",
  "function linkToRecord(bytes sourceName, uint256 recordId)",
  "event Linked(uint256 indexed recordId, bytes32 indexed node, bytes name)",
]);

const LINKED_EVENT = parseAbiItem("event Linked(uint256 indexed recordId, bytes32 indexed node, bytes name)");

const ALLOWED_URL_PROTOCOLS = new Set(["https:", "http:", "ipfs:"]);

export class InvalidEnsNameError extends Error {
  constructor(input: string, cause?: unknown) {
    super(`Invalid ENS name: ${input}`, { cause });
    this.name = "InvalidEnsNameError";
  }
}

export function getCreditParent(): string {
  return normalize((process.env.X407_CREDIT_PARENT ?? "credit.x407.eth").trim());
}

function requireEnv(key: string): string {
  const v = process.env[key]?.trim();
  if (!v) throw new Error(`${key} is not set`);
  return v;
}

let cachedSepoliaClient: PublicClient<Transport, Chain> | null = null;
let cachedSepoliaRpc: string | null = null;

export function getSepoliaClient(): PublicClient<Transport, Chain> {
  const url = requireEnv("SEPOLIA_RPC_URL");
  if (!cachedSepoliaClient || cachedSepoliaRpc !== url) {
    cachedSepoliaRpc = url;
    cachedSepoliaClient = createPublicClient({
      chain: sepolia,
      transport: http(url, { batch: true }),
      pollingInterval: 1_000,
    });
  }
  return cachedSepoliaClient;
}

export function getMainnetClient(): PublicClient<Transport, Chain> {
  const url = requireEnv("MAINNET_RPC_URL");
  return createPublicClient({
    chain: mainnet,
    transport: http(url, { batch: true }),
  });
}

function getWallet(pkEnv: "X407_OWNER_PK" | "X407_AGENT_PK"): WalletClient<Transport, Chain> {
  const raw = requireEnv(pkEnv);
  const pk = (raw.startsWith("0x") ? raw : `0x${raw}`) as Hex;
  const account = privateKeyToAccount(pk);
  return createWalletClient({
    account,
    chain: sepolia,
    transport: http(requireEnv("SEPOLIA_RPC_URL"), { batch: true }),
  });
}

/**
 * Ensures ENS reads execute at request time inside Next.js (PRD N5).
 * When invoked from CLI scripts or unit tests outside a Next.js request store,
 * Next throws the explicit missing-request-scope error, which we allow through.
 */
export async function ensureRequestTime(): Promise<void> {
  try {
    const { connection } = await import("next/server");
    await connection();
  } catch (err) {
    if (err instanceof Error && err.message.includes("was called outside a request scope")) {
      return;
    }
    throw err;
  }
}

export function normalizeEnsName(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) throw new InvalidEnsNameError(input);
  try {
    return normalize(trimmed);
  } catch (err) {
    throw new InvalidEnsNameError(input, err);
  }
}

export function qualifySubname(input: string, parent = getCreditParent()): string {
  const clean = normalizeEnsName(input);
  return clean.includes(".") ? clean : normalizeEnsName(`${clean}.${parent}`);
}

export function assertSingleLabel(label: string, parent = getCreditParent()): { label: string; name: string } {
  const trimmed = label.trim();
  if (!trimmed || trimmed.includes(".")) {
    throw new InvalidEnsNameError(label);
  }
  const cleanLabel = normalizeEnsName(trimmed);
  const name = normalizeEnsName(`${cleanLabel}.${parent}`);
  return { label: cleanLabel, name };
}

export function urErrorName(err: unknown): string | undefined {
  if (!(err instanceof BaseError)) return undefined;
  const c = err.walk((e) => e instanceof ContractFunctionRevertedError);
  return c instanceof ContractFunctionRevertedError ? c.data?.errorName : undefined;
}

export function isAllowedUrl(value: string | undefined): value is string {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return ALLOWED_URL_PROTOCOLS.has(parsed.protocol);
  } catch {
    return false;
  }
}

export function parseListing(raw: string | null | undefined): Listing | undefined {
  if (!raw) return undefined;
  try {
    const data = JSON.parse(raw) as Record<string, unknown>;
    if (!data || typeof data !== "object") return undefined;
    const kind = data.kind;
    if (kind !== "service" && kind !== "hts-ft" && kind !== "hts-nft") return undefined;
    const title =
      typeof data.title === "string" && data.title.trim()
        ? data.title.trim()
        : typeof data.token === "string" && data.token.trim()
          ? data.token.trim()
          : kind;
    const listing: Listing = { kind, title };
    if (typeof data.token === "string" && data.token.trim()) {
      listing.token = data.token.trim();
    }
    if (typeof data.amount === "number" && Number.isFinite(data.amount) && data.amount >= 0) {
      listing.amount = data.amount;
    }
    if (typeof data.priceHbar === "number" && Number.isFinite(data.priceHbar) && data.priceHbar >= 0) {
      listing.priceHbar = data.priceHbar;
    }
    if (typeof data.endpoint === "string" && isAllowedUrl(data.endpoint)) {
      listing.endpoint = data.endpoint;
    }
    return listing;
  } catch {
    return undefined;
  }
}

export function serializeListing(listing: Listing): string {
  const payload: Record<string, unknown> = { kind: listing.kind, title: listing.title };
  if (listing.token) payload.token = listing.token;
  if (listing.amount !== undefined) payload.amount = listing.amount;
  if (listing.priceHbar !== undefined) payload.priceHbar = listing.priceHbar;
  if (listing.endpoint) payload.endpoint = listing.endpoint;
  return JSON.stringify(payload);
}

export function dnsEncodeName(name: string): Hex {
  return toHex(packetToBytes(normalizeEnsName(name)));
}

export function dnsDecodeName(hex: Hex): string {
  const b = hexToBytes(hex);
  const out: string[] = [];
  for (let i = 0; i < b.length && b[i] !== 0; i += b[i] + 1) {
    out.push(new TextDecoder().decode(b.subarray(i + 1, i + 1 + b[i])));
  }
  return out.join(".");
}

export function erc7930(chainId: number, address?: Hex): Hex {
  const h = chainId.toString(16);
  const ref = `0x${h.length % 2 ? "0" + h : h}` as Hex;
  const addr = (address?.toLowerCase() ?? "0x") as Hex;
  return concat([
    "0x0001",
    "0x0000",
    toHex(size(ref), { size: 1 }),
    ref,
    toHex(size(addr), { size: 1 }),
    addr,
  ]);
}

export function decodeErc7930List(raw: Hex): Array<{ chainType: number; chainId: bigint; address: Hex | null }> {
  const bytes = hexToBytes(raw);
  if (bytes.length === 0) return [];
  const entries: Array<{ chainType: number; chainId: bigint; address: Hex | null }> = [];
  let offset = 0;
  while (offset < bytes.length) {
    if (offset + 6 > bytes.length) return [];
    const version = (bytes[offset] << 8) | bytes[offset + 1];
    const chainType = (bytes[offset + 2] << 8) | bytes[offset + 3];
    const chainRefLen = bytes[offset + 4];
    if (version !== 1 || offset + 6 + chainRefLen > bytes.length) return [];
    const addrLen = bytes[offset + 5 + chainRefLen];
    const totalLen = 6 + chainRefLen + addrLen;
    if (offset + totalLen > bytes.length) return [];
    let chainId = BigInt(0);
    for (let i = 0; i < chainRefLen; i++) {
      chainId = (chainId << BigInt(8)) | BigInt(bytes[offset + 5 + i]);
    }
    const addrSlice = bytes.subarray(offset + 6 + chainRefLen, offset + totalLen);
    const address = addrLen === 0 ? null : toHex(addrSlice);
    entries.push({ chainType, chainId, address });
    offset += totalLen;
  }
  return entries;
}

export async function readTexts(
  client: PublicClient<Transport, Chain>,
  name: string,
  keys: readonly string[],
  blockNumber?: bigint,
): Promise<{ values: Record<string, string | null>; resolver: Address }> {
  const normalized = normalizeEnsName(name);
  const urAddress = client.chain.contracts?.ensUniversalResolver?.address;
  if (!urAddress) throw new Error(`No Universal Resolver on ${client.chain.name}`);
  const node = namehash(normalized);
  const data = encodeFunctionData({
    abi: UNIVERSAL_RESOLVER_ABI,
    functionName: "multicall",
    args: [
      keys.map((key) =>
        encodeFunctionData({
          abi: UNIVERSAL_RESOLVER_ABI,
          functionName: "text",
          args: [node, key],
        }),
      ),
    ],
  });
  const [result, resolver] = await client.readContract({
    address: urAddress,
    abi: UNIVERSAL_RESOLVER_ABI,
    functionName: "resolve",
    args: [toHex(packetToBytes(normalized)), data],
    blockNumber,
  });
  const rows = decodeFunctionResult({
    abi: UNIVERSAL_RESOLVER_ABI,
    functionName: "multicall",
    data: result,
  });
  const values: Record<string, string | null> = {};
  keys.forEach((k, i) => {
    const r = rows[i];
    if (!r || r === "0x" || size(r) % 32 !== 0) {
      values[k] = null;
      return;
    }
    const decoded = decodeFunctionResult({
      abi: UNIVERSAL_RESOLVER_ABI,
      functionName: "text",
      data: r,
    });
    values[k] = decoded || null;
  });
  return { values, resolver };
}

export async function readDataRecord(
  client: PublicClient<Transport, Chain>,
  name: string,
  key: string,
  blockNumber?: bigint,
): Promise<{ value: Hex | null; resolver: Address }> {
  const normalized = normalizeEnsName(name);
  const urAddress = client.chain.contracts?.ensUniversalResolver?.address;
  if (!urAddress) throw new Error(`No Universal Resolver on ${client.chain.name}`);
  const callData = encodeFunctionData({
    abi: UNIVERSAL_RESOLVER_ABI,
    functionName: "data",
    args: [namehash(normalized), key],
  });
  const [result, resolver] = await client.readContract({
    address: urAddress,
    abi: UNIVERSAL_RESOLVER_ABI,
    functionName: "resolve",
    args: [toHex(packetToBytes(normalized)), callData],
    blockNumber,
  });
  const value = decodeFunctionResult({
    abi: UNIVERSAL_RESOLVER_ABI,
    functionName: "data",
    data: result,
  });
  return { value: value && value !== "0x" ? value : null, resolver };
}

export type CreditCheck = {
  name: string;
  status: "active" | "defaulted" | "unknown";
  limit: number;
  score: number | null;
  hederaAccount: string | null;
  eligible: boolean;
  reason?:
    | "missing_records"
    | "bad_value"
    | "defaulted"
    | "not_x407_name"
    | "no_resolver"
    | "foreign_resolver";
};

function isDirectSubname(name: string, parent: string): boolean {
  const parts = name.split(".");
  const parentParts = parent.split(".");
  return name.endsWith(`.${parent}`) && parts.length === parentParts.length + 1;
}

export async function checkCredit(
  input: string,
  deps?: { client?: PublicClient<Transport, Chain>; parent?: string },
): Promise<CreditCheck> {
  await ensureRequestTime();
  const parent = normalizeEnsName(deps?.parent ?? getCreditParent());
  const name = qualifySubname(input, parent);
  const none = (reason: CreditCheck["reason"]): CreditCheck => ({
    name,
    status: "unknown",
    limit: 0,
    score: null,
    hederaAccount: null,
    eligible: false,
    reason,
  });
  if (!isDirectSubname(name, parent)) return none("not_x407_name");

  const client = deps?.client ?? getSepoliaClient();
  let values: Record<string, string | null>;
  try {
    const [got, parentResolver] = await Promise.all([
      readTexts(client, name, [KEYS.limit, KEYS.score, KEYS.status, KEYS.hederaAccount]),
      client.getEnsResolver({ name: parent }),
    ]);
    if (!parentResolver || isAddressEqual(parentResolver, zeroAddress)) return none("no_resolver");
    if (!isAddressEqual(got.resolver, parentResolver)) return none("foreign_resolver");
    values = got.values;
  } catch (err) {
    if (urErrorName(err)) return none("no_resolver");
    throw err;
  }

  const status = values[KEYS.status];
  const limitRaw = values[KEYS.limit];
  if (!status || limitRaw == null) return none("missing_records");
  const limit = Number(limitRaw);
  const scoreRaw = values[KEYS.score];
  const scoreParsed = scoreRaw != null ? Number(scoreRaw) : NaN;
  if ((status !== "active" && status !== "defaulted") || !Number.isFinite(limit) || limit < 0) {
    return none("bad_value");
  }
  const score = Number.isInteger(scoreParsed) && scoreParsed >= 0 && scoreParsed <= 100 ? scoreParsed : null;
  const hederaAccount = values[KEYS.hederaAccount] ?? null;
  if (status === "defaulted") {
    return { name, status, limit: 0, score, hederaAccount, eligible: false, reason: "defaulted" };
  }
  return { name, status: "active", limit, score, hederaAccount, eligible: limit > 0 };
}

export function parseCreditRecord(name: string, values: Record<string, string | null>): CreditRecord | null {
  const statusRaw = values[KEYS.status];
  const limitRaw = values[KEYS.limit];
  if ((statusRaw !== "active" && statusRaw !== "defaulted") || limitRaw == null) return null;
  const parsedLimit = Number(limitRaw);
  if (!Number.isFinite(parsedLimit) || parsedLimit < 0) return null;
  const limit = statusRaw === "defaulted" ? 0 : parsedLimit;
  const scoreParsed = values[KEYS.score] != null ? Number(values[KEYS.score]) : 0;
  const score =
    Number.isInteger(scoreParsed) && scoreParsed >= 0 && scoreParsed <= 100 ? scoreParsed : 0;
  const status: Status = statusRaw;
  const hederaAccount = values[KEYS.hederaAccount] ?? "";
  const endpointRaw = values[KEYS.endpointWeb] ?? undefined;
  const endpoint = isAllowedUrl(endpointRaw) ? endpointRaw : undefined;
  const context = values[KEYS.context] ?? undefined;
  const offer = parseListing(values[KEYS.offer]);
  const want = parseListing(values[KEYS.want]);

  const record: CreditRecord = {
    name,
    limit,
    score,
    status,
    hederaAccount,
  };
  if (endpoint) record.endpoint = endpoint;
  if (context) record.context = context;
  if (offer) record.offer = offer;
  if (want) record.want = want;
  return record;
}

export async function listCreditSubnames(deps?: {
  client?: PublicClient<Transport, Chain>;
  parent?: string;
  fromBlock?: bigint;
  blockChunkSize?: bigint;
}): Promise<string[]> {
  await ensureRequestTime();
  const client = deps?.client ?? getSepoliaClient();
  const parent = normalizeEnsName(deps?.parent ?? getCreditParent());
  const creditResolver = await client.getEnsResolver({ name: parent });
  if (!creditResolver || isAddressEqual(creditResolver, zeroAddress)) return [];

  const fromEnv = process.env.X407_CREDIT_FROM_BLOCK?.trim();
  const startBlock = deps?.fromBlock ?? (fromEnv ? BigInt(fromEnv) : BigInt(0));
  const latestBlock = await client.getBlockNumber();
  if (startBlock > latestBlock) return [];

  const chunkSize = deps?.blockChunkSize ?? BigInt(45_000);
  const live = new Map<Hex, string>();

  for (let from = startBlock; from <= latestBlock; from += chunkSize + BigInt(1)) {
    const to = from + chunkSize > latestBlock ? latestBlock : from + chunkSize;
    const logs = await client.getLogs({
      address: creditResolver,
      event: LINKED_EVENT,
      fromBlock: from,
      toBlock: to,
    });
    for (const log of logs) {
      const { recordId, node, name } = log.args;
      if (!node) continue;
      if (recordId === BigInt(0)) {
        live.delete(node);
      } else if (name) {
        live.set(node, normalizeEnsName(dnsDecodeName(name)));
      }
    }
  }

  return [...live.values()].filter((n) => isDirectSubname(n, parent));
}

export type AgentIdentitySummary = {
  name: string;
  hederaAccount: string | null;
  context: string | null;
  endpoints: {
    web: string | null;
    mcp: string | null;
    a2a: string | null;
  };
  erc8004Verified: boolean;
  paymentPreference: Array<{ chainType: number; chainId: bigint; address: Hex | null }>;
  ownedAccountsProofs?: {
    accounts: Address[];
    verified: boolean[];
  };
};

export async function getAgentIdentity(
  name: string,
  deps?: {
    client?: PublicClient<Transport, Chain>;
    erc8004Registry?: Hex;
    erc8004ChainId?: number;
    erc8004AgentId?: string;
  },
): Promise<AgentIdentitySummary | null> {
  await ensureRequestTime();
  const client = deps?.client ?? getSepoliaClient();
  const normalized = normalizeEnsName(name);
  const keys = [
    KEYS.hederaAccount,
    KEYS.context,
    KEYS.endpointWeb,
    KEYS.endpointMcp,
    KEYS.endpointA2a,
  ] as string[];

  const registry = deps?.erc8004Registry ?? (process.env.ERC8004_REGISTRY?.trim() as Hex | undefined);
  const chainIdRaw = deps?.erc8004ChainId ?? Number(process.env.ERC8004_CHAIN_ID ?? 296);
  const agentId = deps?.erc8004AgentId ?? process.env.ERC8004_AGENT_ID?.trim();
  const regKey =
    registry && agentId && !/[[\]]/.test(agentId)
      ? `agent-registration[${erc7930(chainIdRaw, registry)}][${agentId}]`
      : null;
  if (regKey) keys.push(regKey);

  let values: Record<string, string | null>;
  try {
    const res = await readTexts(client, normalized, keys);
    if (isAddressEqual(res.resolver, zeroAddress)) return null;
    values = res.values;
  } catch (err) {
    if (urErrorName(err)) return null;
    throw err;
  }

  let paymentPreference: Array<{ chainType: number; chainId: bigint; address: Hex | null }> = [];
  try {
    const pref = await readDataRecord(client, normalized, KEYS.paymentPreference);
    if (pref.value) paymentPreference = decodeErc7930List(pref.value);
  } catch (err) {
    if (!urErrorName(err)) throw err;
  }

  let ownedAccountsProofs: { accounts: Address[]; verified: boolean[] } | undefined;
  try {
    const owned = await verifyOwnedAccounts(client, normalized, 296);
    if (owned.accounts.length > 0) ownedAccountsProofs = owned;
  } catch {
    // ENSIP-28 owned-account proofs are optional
  }

  return {
    name: normalized,
    hederaAccount: values[KEYS.hederaAccount] ?? null,
    context: values[KEYS.context] ?? null,
    endpoints: {
      web: isAllowedUrl(values[KEYS.endpointWeb] ?? undefined) ? values[KEYS.endpointWeb] : null,
      mcp: isAllowedUrl(values[KEYS.endpointMcp] ?? undefined) ? values[KEYS.endpointMcp] : null,
      a2a: isAllowedUrl(values[KEYS.endpointA2a] ?? undefined) ? values[KEYS.endpointA2a] : null,
    },
    erc8004Verified: regKey ? Boolean(values[regKey]) : false,
    paymentPreference,
    ...(ownedAccountsProofs ? { ownedAccountsProofs } : {}),
  };
}

export const ENSIP28_TYPES = {
  Consent: [
    { name: "node", type: "bytes32" },
    { name: "accountChainId", type: "uint256" },
    { name: "account", type: "address" },
    { name: "expiresAt", type: "uint256" },
  ],
} as const;

export function ensip28Domain(recordsChainId: number = sepolia.id) {
  return {
    name: "ENS Name Owned Accounts",
    version: "1",
    chainId: recordsChainId,
  } as const;
}

export async function verifyOwnedAccountConsent(params: {
  name: string;
  accountChainId: number;
  account: Address;
  expiresAt: bigint;
  signature: Hex;
  recordsChainId?: number;
  nowSec?: bigint;
}): Promise<boolean> {
  const now = params.nowSec ?? BigInt(Math.floor(Date.now() / 1000));
  if (params.expiresAt <= now || params.expiresAt > now + BigInt(2 * 365 * 86400)) {
    return false;
  }
  if (!params.signature || params.signature === "0x" || isAddressEqual(params.account, zeroAddress)) {
    return false;
  }
  try {
    const recovered = await recoverTypedDataAddress({
      domain: ensip28Domain(params.recordsChainId ?? sepolia.id),
      types: ENSIP28_TYPES,
      primaryType: "Consent",
      message: {
        node: namehash(normalizeEnsName(params.name)),
        accountChainId: BigInt(params.accountChainId),
        account: params.account,
        expiresAt: params.expiresAt,
      },
      signature: params.signature,
    });
    return isAddressEqual(recovered, params.account);
  } catch {
    return false;
  }
}

export async function verifyOwnedAccounts(
  client: PublicClient<Transport, Chain>,
  name: string,
  accountChainId: number,
  nowSec?: bigint,
  blockNumber?: bigint,
): Promise<{ accounts: Address[]; verified: boolean[] }> {
  const decoded = await decodeOwnedAccounts(client, name, accountChainId, blockNumber);
  const verified = await Promise.all(
    decoded.accounts.map(async (account) => {
      const proof = decoded.proofs.find((p) => isAddressEqual(p.account, account));
      if (!proof) return false;
      return verifyOwnedAccountConsent({
        name,
        accountChainId,
        account,
        expiresAt: proof.expiresAt,
        signature: proof.signature,
        recordsChainId: client.chain.id,
        nowSec,
      });
    }),
  );
  return { accounts: decoded.accounts, verified };
}

export async function decodeOwnedAccounts(
  client: PublicClient<Transport, Chain>,
  name: string,
  chainId: number,
  blockNumber?: bigint,
): Promise<{ accounts: Address[]; proofs: Array<{ account: Address; expiresAt: bigint; signature: Hex }> }> {
  const normalized = normalizeEnsName(name);
  const { value } = await readDataRecord(client, normalized, `accounts[${chainId}]`, blockNumber);
  if (!value || value === "0x") return { accounts: [], proofs: [] };
  const rawBytes = hexToBytes(value);
  if (rawBytes.length === 0 || rawBytes.length % 32 !== 0) return { accounts: [], proofs: [] };

  const count = rawBytes.length / 32;
  const accounts = decodeAbiParameters(
    Array.from({ length: count }, () => ({ type: "address" as const })),
    value,
  ) as Address[];

  const proofs = await Promise.all(
    accounts.map(async (account) => {
      const key = `accounts[${chainId}][${account.toLowerCase()}]`;
      const { value: proofHex } = await readDataRecord(client, normalized, key, blockNumber);
      if (!proofHex) return null;
      const [expiresAt, signature] = decodeAbiParameters(
        [{ type: "uint256" }, { type: "bytes" }],
        proofHex,
      ) as [bigint, Hex];
      return { account, expiresAt, signature };
    }),
  );

  return {
    accounts,
    proofs: proofs.filter((p): p is { account: Address; expiresAt: bigint; signature: Hex } => p !== null),
  };
}

export type EnsAdapterDeps = {
  client?: PublicClient<Transport, Chain>;
  ownerWallet?: WalletClient<Transport, Chain>;
  agentWallet?: WalletClient<Transport, Chain>;
  parent?: string;
};

async function requireCreditResolver(
  client: PublicClient<Transport, Chain>,
  name: string,
  parent: string,
): Promise<Address> {
  const [resolver, parentResolver] = await Promise.all([
    client.getEnsResolver({ name }),
    client.getEnsResolver({ name: parent }),
  ]);
  if (!parentResolver || isAddressEqual(parentResolver, zeroAddress)) {
    throw new Error(`Parent ${parent} has no resolver`);
  }
  if (!resolver || isAddressEqual(resolver, zeroAddress) || !isAddressEqual(resolver, parentResolver)) {
    throw new Error(`${name} is not served by the credit resolver`);
  }
  return resolver;
}

async function execMulticall(
  client: PublicClient<Transport, Chain>,
  wallet: WalletClient<Transport, Chain>,
  resolver: Address,
  calls: Hex[],
): Promise<Hex> {
  if (!wallet.account) throw new Error("Wallet client has no account");
  const { request } = await client.simulateContract({
    account: wallet.account,
    address: resolver,
    abi: PERMISSIONED_RESOLVER_ABI,
    functionName: "multicall",
    args: [calls],
  });
  const hash = await wallet.writeContract(request);
  const rcpt = await client.waitForTransactionReceipt({ hash, pollingInterval: 1_000 });
  if (rcpt.status !== "success") {
    throw new Error(`ENS multicall reverted: ${hash}`);
  }
  return hash;
}

export function createEnsAdapter(deps?: EnsAdapterDeps): EnsAdapter {
  const parent = normalizeEnsName(deps?.parent ?? getCreditParent());
  const client = () => deps?.client ?? getSepoliaClient();
  const owner = () => deps?.ownerWallet ?? getWallet("X407_OWNER_PK");
  const agent = () => deps?.agentWallet ?? getWallet("X407_AGENT_PK");

  return {
    async getCredit(input: string): Promise<CreditRecord | null> {
      await ensureRequestTime();
      const name = qualifySubname(input, parent);
      if (!isDirectSubname(name, parent)) return null;
      const pub = client();
      try {
        const [got, parentResolver] = await Promise.all([
          readTexts(pub, name, ALL_RECORD_KEYS),
          pub.getEnsResolver({ name: parent }),
        ]);
        if (!parentResolver || isAddressEqual(parentResolver, zeroAddress)) return null;
        if (!isAddressEqual(got.resolver, parentResolver)) return null;
        return parseCreditRecord(name, got.values);
      } catch (err) {
        if (urErrorName(err)) return null;
        throw err;
      }
    },

    async createSubname(label: string, init: Omit<CreditRecord, "name">): Promise<{ txHashes: string[] }> {
      const { name } = assertSingleLabel(label, parent);
      const pub = client();
      const [existing, parentResolver] = await Promise.all([
        readTexts(pub, name, [KEYS.status]),
        pub.getEnsResolver({ name: parent }),
      ]);
      if (!parentResolver || isAddressEqual(parentResolver, zeroAddress)) {
        throw new Error(`Parent ${parent} has no resolver`);
      }
      if (!existing.resolver || isAddressEqual(existing.resolver, zeroAddress) || !isAddressEqual(existing.resolver, parentResolver)) {
        throw new Error(`${name} is not served by the credit resolver`);
      }
      if (existing.values[KEYS.status]) {
        throw new Error(`Borrower ${name} already exists (credit.status=${existing.values[KEYS.status]})`);
      }

      const dns = dnsEncodeName(name);
      const calls: Hex[] = [
        encodeFunctionData({
          abi: PERMISSIONED_RESOLVER_ABI,
          functionName: "setText",
          args: [dns, KEYS.limit, String(init.limit)],
        }),
        encodeFunctionData({
          abi: PERMISSIONED_RESOLVER_ABI,
          functionName: "setText",
          args: [dns, KEYS.score, String(init.score)],
        }),
        encodeFunctionData({
          abi: PERMISSIONED_RESOLVER_ABI,
          functionName: "setText",
          args: [dns, KEYS.status, init.status],
        }),
        encodeFunctionData({
          abi: PERMISSIONED_RESOLVER_ABI,
          functionName: "setText",
          args: [dns, KEYS.hederaAccount, init.hederaAccount],
        }),
      ];
      if (init.endpoint !== undefined) {
        calls.push(
          encodeFunctionData({
            abi: PERMISSIONED_RESOLVER_ABI,
            functionName: "setText",
            args: [dns, KEYS.endpointWeb, init.endpoint],
          }),
        );
      }
      if (init.context !== undefined) {
        calls.push(
          encodeFunctionData({
            abi: PERMISSIONED_RESOLVER_ABI,
            functionName: "setText",
            args: [dns, KEYS.context, init.context],
          }),
        );
      }
      if (init.offer !== undefined) {
        calls.push(
          encodeFunctionData({
            abi: PERMISSIONED_RESOLVER_ABI,
            functionName: "setText",
            args: [dns, KEYS.offer, serializeListing(init.offer)],
          }),
        );
      }
      if (init.want !== undefined) {
        calls.push(
          encodeFunctionData({
            abi: PERMISSIONED_RESOLVER_ABI,
            functionName: "setText",
            args: [dns, KEYS.want, serializeListing(init.want)],
          }),
        );
      }

      const txHash = await execMulticall(pub, owner(), parentResolver, calls);
      return { txHashes: [txHash] };
    },

    async setCredit(
      label: string,
      patch: Partial<Pick<CreditRecord, "limit" | "score" | "status">>,
    ): Promise<{ txHash: string }> {
      const { name } = assertSingleLabel(label, parent);
      const pub = client();
      const resolver = await requireCreditResolver(pub, name, parent);
      const dns = dnsEncodeName(name);
      const calls: Hex[] = [];
      if (patch.limit !== undefined) {
        calls.push(
          encodeFunctionData({
            abi: PERMISSIONED_RESOLVER_ABI,
            functionName: "setText",
            args: [dns, KEYS.limit, String(patch.limit)],
          }),
        );
      }
      if (patch.score !== undefined) {
        calls.push(
          encodeFunctionData({
            abi: PERMISSIONED_RESOLVER_ABI,
            functionName: "setText",
            args: [dns, KEYS.score, String(patch.score)],
          }),
        );
      }
      if (patch.status !== undefined) {
        calls.push(
          encodeFunctionData({
            abi: PERMISSIONED_RESOLVER_ABI,
            functionName: "setText",
            args: [dns, KEYS.status, patch.status],
          }),
        );
      }
      if (calls.length === 0) throw new Error("setCredit requires at least one field");
      const txHash = await execMulticall(pub, agent(), resolver, calls);
      return { txHash };
    },

    async setListing(
      label: string,
      patch: { offer?: Listing | null; want?: Listing | null },
    ): Promise<{ txHash: string }> {
      const { name } = assertSingleLabel(label, parent);
      const pub = client();
      const resolver = await requireCreditResolver(pub, name, parent);
      const dns = dnsEncodeName(name);
      const calls: Hex[] = [];
      if (patch.offer !== undefined) {
        calls.push(
          encodeFunctionData({
            abi: PERMISSIONED_RESOLVER_ABI,
            functionName: "setText",
            args: [dns, KEYS.offer, patch.offer === null ? "" : serializeListing(patch.offer)],
          }),
        );
      }
      if (patch.want !== undefined) {
        calls.push(
          encodeFunctionData({
            abi: PERMISSIONED_RESOLVER_ABI,
            functionName: "setText",
            args: [dns, KEYS.want, patch.want === null ? "" : serializeListing(patch.want)],
          }),
        );
      }
      if (calls.length === 0) throw new Error("setListing requires offer or want");
      const txHash = await execMulticall(pub, owner(), resolver, calls);
      return { txHash };
    },

    async prune(label: string): Promise<{ txHash: string }> {
      const { name } = assertSingleLabel(label, parent);
      const pub = client();
      const resolver = await requireCreditResolver(pub, name, parent);
      const dns = dnsEncodeName(name);
      const wallet = owner();
      if (!wallet.account) throw new Error("Owner wallet has no account");
      const { request } = await pub.simulateContract({
        account: wallet.account,
        address: resolver,
        abi: PERMISSIONED_RESOLVER_ABI,
        functionName: "linkToRecord",
        args: [dns, BigInt(0)],
      });
      const hash = await wallet.writeContract(request);
      const rcpt = await pub.waitForTransactionReceipt({ hash, pollingInterval: 1_000 });
      if (rcpt.status !== "success") {
        throw new Error(`ENS prune linkToRecord reverted: ${hash}`);
      }
      return { txHash: hash };
    },
  };
}

let defaultAdapter: EnsAdapter | null = null;
export function getEnsAdapter(): EnsAdapter {
  if (!defaultAdapter) defaultAdapter = createEnsAdapter();
  return defaultAdapter;
}
