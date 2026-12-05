import assert from "node:assert/strict";
import { decodeFunctionData, encodeFunctionResult, namehash, zeroAddress, type Address, type Chain, type Hex, type PublicClient, type Transport, type WalletClient } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import {
  ENSIP28_TYPES,
  InvalidEnsNameError,
  KEYS,
  PERMISSIONED_RESOLVER_ABI,
  UNIVERSAL_RESOLVER_ABI,
  checkCredit,
  createEnsAdapter,
  decodeErc7930List,
  dnsDecodeName,
  dnsEncodeName,
  ensip28Domain,
  erc7930,
  normalizeEnsName,
  parseCreditRecord,
  parseListing,
  serializeListing,
  verifyOwnedAccountConsent,
} from "./ens";

const PARENT = "credit.x407.eth";
const CREDIT_RESOLVER = "0x1111111111111111111111111111111111111111" as Address;
const FOREIGN_RESOLVER = "0x2222222222222222222222222222222222222222" as Address;

function encodeTextMulticallResponse(values: Array<string | null>): Hex {
  const encodedRows = values.map((v) =>
    v === null
      ? ("0x" as Hex)
      : encodeFunctionResult({
          abi: UNIVERSAL_RESOLVER_ABI,
          functionName: "text",
          result: v,
        }),
  );
  return encodeFunctionResult({
    abi: UNIVERSAL_RESOLVER_ABI,
    functionName: "multicall",
    result: encodedRows,
  });
}

function makeMockClient(opts: {
  parentResolver?: Address;
  nameResolver?: Address;
  records?: Record<string, string | null>;
  throwOnResolve?: Error;
}): PublicClient<Transport, Chain> {
  const parentResolver = opts.parentResolver ?? CREDIT_RESOLVER;
  const nameResolver = opts.nameResolver ?? CREDIT_RESOLVER;
  const records = opts.records ?? {};

  return {
    chain: sepolia,
    getEnsResolver: async ({ name }: { name: string }) => {
      if (name === PARENT) return parentResolver;
      return nameResolver;
    },
    readContract: async ({ args }: { args: [Hex, Hex] }) => {
      if (opts.throwOnResolve) throw opts.throwOnResolve;
      // Extract keys in order from ALL_RECORD_KEYS or checkCredit keys by decoding multicall calldata?
      // Simpler: decode args[1] (multicall(bytes[])) -> each text(bytes32,string)
      const { decodeFunctionData } = await import("viem");
      const outer = decodeFunctionData({ abi: UNIVERSAL_RESOLVER_ABI, data: args[1] });
      const innerCalls = outer.args[0] as Hex[];
      const orderedValues = innerCalls.map((callHex) => {
        const inner = decodeFunctionData({ abi: UNIVERSAL_RESOLVER_ABI, data: callHex });
        const key = inner.args[1] as string;
        return records[key] ?? null;
      });
      return [encodeTextMulticallResponse(orderedValues), nameResolver] as const;
    },
  } as unknown as PublicClient<Transport, Chain>;
}

// 1. Normalization
assert.equal(normalizeEnsName("  Nimbus.Credit.X407.ETH "), "nimbus.credit.x407.eth");
assert.throws(() => normalizeEnsName(""), InvalidEnsNameError);
assert.throws(() => normalizeEnsName("bad name with spaces.eth"), InvalidEnsNameError);

// 2. ERC-7930 encoding & decoding
assert.equal(
  erc7930(1, "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432"),
  "0x000100000101148004a169fb4a3325136eb29fa0ceb6d2e539a432",
);
assert.equal(
  erc7930(8453, "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913"),
  "0x0001000002210514833589fcd6edb6e08f4c7c32d4f71b54bda02913",
);
assert.equal(erc7930(1), "0x00010000010100");
assert.equal(
  erc7930(296, "0x8004A818BFB912233c491871b3d84c89A494BD9e"),
  "0x00010000020128148004a818bfb912233c491871b3d84c89a494bd9e",
);
assert.equal(erc7930(296), "0x0001000002012800");
assert.deepEqual(decodeErc7930List("0x0001000002012800"), [
  { chainType: 0, chainId: BigInt(296), address: null },
]);
assert.deepEqual(decodeErc7930List("0x00010000dead"), []); // malformed returns empty

// 3. DNS wire encoding roundtrip
assert.equal(dnsDecodeName(dnsEncodeName("alice.credit.x407.eth")), "alice.credit.x407.eth");

// 4. Listing parsing & serialization
const offer = parseListing(
  serializeListing({
    kind: "service",
    title: "LLM inference",
    priceHbar: 0.8,
    endpoint: "https://lumen.example/infer",
  }),
);
assert.deepEqual(offer, {
  kind: "service",
  title: "LLM inference",
  priceHbar: 0.8,
  endpoint: "https://lumen.example/infer",
});
assert.equal(parseListing("not json"), undefined);
assert.equal(parseListing('{"kind":"invalid"}'), undefined);
assert.deepEqual(
  parseListing('{"kind":"service","title":"X","endpoint":"javascript:alert(1)"}'),
  { kind: "service", title: "X" },
);

// 5. parseCreditRecord
assert.equal(parseCreditRecord("a.credit.x407.eth", { [KEYS.status]: "active", [KEYS.limit]: null }), null);
assert.equal(parseCreditRecord("a.credit.x407.eth", { [KEYS.status]: "bogus", [KEYS.limit]: "5" }), null);
assert.deepEqual(
  parseCreditRecord("a.credit.x407.eth", {
    [KEYS.status]: "defaulted",
    [KEYS.limit]: "10",
    [KEYS.score]: "25",
    [KEYS.hederaAccount]: "0.0.1234",
  }),
  {
    name: "a.credit.x407.eth",
    limit: 0,
    score: 25,
    status: "defaulted",
    hederaAccount: "0.0.1234",
  },
);

// 6. getCredit & checkCredit with mocked PublicClient
const activeClient = makeMockClient({
  records: {
    [KEYS.limit]: "6.25",
    [KEYS.score]: "68",
    [KEYS.status]: "active",
    [KEYS.hederaAccount]: "0.0.5188012",
    [KEYS.endpointWeb]: "https://nimbus.example/agent",
    [KEYS.context]: "Research agent",
    [KEYS.offer]: '{"kind":"hts-nft","title":"Market pass","token":"0.0.7102","amount":1,"priceHbar":2}',
  },
});

const adapter = createEnsAdapter({ client: activeClient, parent: PARENT });
const nimbus = await adapter.getCredit("nimbus");
assert.deepEqual(nimbus, {
  name: "nimbus.credit.x407.eth",
  limit: 6.25,
  score: 68,
  status: "active",
  hederaAccount: "0.0.5188012",
  endpoint: "https://nimbus.example/agent",
  context: "Research agent",
  offer: { kind: "hts-nft", title: "Market pass", token: "0.0.7102", amount: 1, priceHbar: 2 },
});

const checkOk = await checkCredit("nimbus", { client: activeClient, parent: PARENT });
assert.deepEqual(checkOk, {
  name: "nimbus.credit.x407.eth",
  status: "active",
  limit: 6.25,
  score: 68,
  hederaAccount: "0.0.5188012",
  eligible: true,
});

// Foreign resolver must fail closed
const foreignClient = makeMockClient({
  nameResolver: FOREIGN_RESOLVER,
  records: { [KEYS.limit]: "20", [KEYS.status]: "active" },
});
assert.equal(await createEnsAdapter({ client: foreignClient, parent: PARENT }).getCredit("nimbus"), null);
assert.equal((await checkCredit("nimbus", { client: foreignClient, parent: PARENT })).reason, "foreign_resolver");

// Missing parent resolver must fail closed
const noParentClient = makeMockClient({ parentResolver: zeroAddress });
assert.equal((await checkCredit("nimbus", { client: noParentClient, parent: PARENT })).reason, "no_resolver");

// Non-x407 name rejected
assert.equal((await checkCredit("evil.eth", { client: activeClient, parent: PARENT })).reason, "not_x407_name");

// 7. ENSIP-28 EIP-712 consent ecrecover verification
const testSigner = privateKeyToAccount(
  "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
);
const nowSec = BigInt(1_800_000_000);
const expiresAt = nowSec + BigInt(30 * 86400);
const consentSig = await testSigner.signTypedData({
  domain: ensip28Domain(sepolia.id),
  types: ENSIP28_TYPES,
  primaryType: "Consent",
  message: {
    node: namehash("agent.credit.x407.eth"),
    accountChainId: BigInt(296),
    account: testSigner.address,
    expiresAt,
  },
});
assert.equal(
  await verifyOwnedAccountConsent({
    name: "agent.credit.x407.eth",
    accountChainId: 296,
    account: testSigner.address,
    expiresAt,
    signature: consentSig,
    nowSec,
  }),
  true,
);
assert.equal(
  await verifyOwnedAccountConsent({
    name: "agent.credit.x407.eth",
    accountChainId: 296,
    account: testSigner.address,
    expiresAt: nowSec - BigInt(1),
    signature: consentSig,
    nowSec,
  }),
  false,
);
assert.equal(
  await verifyOwnedAccountConsent({
    name: "agent.credit.x407.eth",
    accountChainId: 296,
    account: "0x000000000000000000000000000000000000dEaD",
    expiresAt,
    signature: consentSig,
    nowSec,
  }),
  false,
);

// 8. createSubname batches all initial setText calls into one single multicall tx
let writeCalls = 0;
let simulatedArgs: readonly Hex[] = [];
const writeMockClient = {
  ...makeMockClient({ records: {} }),
  simulateContract: async ({ args }: { args: [readonly Hex[]] }) => {
    simulatedArgs = args[0];
    return { request: { address: CREDIT_RESOLVER, abi: PERMISSIONED_RESOLVER_ABI, functionName: "multicall", args } };
  },
  waitForTransactionReceipt: async () => ({ status: "success" as const }),
} as unknown as PublicClient<Transport, Chain>;
const mockOwnerWallet = {
  account: testSigner,
  writeContract: async () => {
    writeCalls += 1;
    return "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" as Hex;
  },
} as unknown as WalletClient<Transport, Chain>;
const singleTxRes = await createEnsAdapter({
  client: writeMockClient,
  ownerWallet: mockOwnerWallet,
  parent: PARENT,
}).createSubname("fast", {
  limit: 3,
  score: 50,
  status: "active",
  hederaAccount: "0.0.1234",
  endpoint: "https://fast.example",
});
assert.equal(writeCalls, 1);
assert.equal(singleTxRes.txHashes.length, 1);
assert.equal(simulatedArgs.length, 5);
const writtenKeys = simulatedArgs.map((callHex) => {
  const decoded = decodeFunctionData({ abi: PERMISSIONED_RESOLVER_ABI, data: callHex });
  return decoded.args[1] as string;
});
assert.deepEqual(writtenKeys, [KEYS.limit, KEYS.score, KEYS.status, KEYS.hederaAccount, KEYS.endpointWeb]);

console.log("ens ok");
