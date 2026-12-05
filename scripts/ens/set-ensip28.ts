import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  createPublicClient,
  createWalletClient,
  encodeAbiParameters,
  encodeFunctionData,
  http,
  isAddressEqual,
  namehash,
  zeroAddress,
  type Hex,
} from "../../apps/web/node_modules/viem";
import { privateKeyToAccount } from "../../apps/web/node_modules/viem/accounts";
import { sepolia } from "../../apps/web/node_modules/viem/chains";
import {
  ENSIP28_TYPES,
  PERMISSIONED_RESOLVER_ABI,
  dnsEncodeName,
  ensip28Domain,
  verifyOwnedAccounts,
} from "../../apps/web/src/lib/data/ens";

const HEDERA_CHAIN_ID = 296;
const TARGET_NAME = "agent.credit.x407.eth";

function requireEnv(name: string): string {
  const val = process.env[name]?.trim();
  if (!val) throw new Error(`${name} is not set`);
  return val;
}

function loadHederaPk(): Hex {
  const fromEnv = process.env.HEDERA_PRIVATE_KEY?.trim();
  if (fromEnv) return (fromEnv.startsWith("0x") ? fromEnv : `0x${fromEnv}`) as Hex;

  const candidates = [
    path.resolve(process.cwd(), ".secrets/hedera-testnet.json"),
    path.resolve(process.cwd(), "../.secrets/hedera-testnet.json"),
    path.resolve(process.cwd(), "../../wt/.secrets/hedera-testnet.json"),
  ];
  for (const file of candidates) {
    if (fs.existsSync(file)) {
      const parsed = JSON.parse(fs.readFileSync(file, "utf8")) as { x407?: { privateKey?: string } };
      const pk = parsed.x407?.privateKey?.trim();
      if (pk) return (pk.startsWith("0x") ? pk : `0x${pk}`) as Hex;
    }
  }
  throw new Error("HEDERA_PRIVATE_KEY or x407.privateKey in .secrets/hedera-testnet.json not found");
}

async function main() {
  const sepoliaRpc = requireEnv("SEPOLIA_RPC_URL");
  const ownerPkRaw = requireEnv("X407_OWNER_PK");
  const ownerPk = (ownerPkRaw.startsWith("0x") ? ownerPkRaw : `0x${ownerPkRaw}`) as Hex;
  const ownerAccount = privateKeyToAccount(ownerPk);
  const hederaAccount = privateKeyToAccount(loadHederaPk());

  const pub = createPublicClient({ chain: sepolia, transport: http(sepoliaRpc) });
  const ownerWallet = createWalletClient({
    account: ownerAccount,
    chain: sepolia,
    transport: http(sepoliaRpc),
  });

  const existing = await verifyOwnedAccounts(pub, TARGET_NAME, HEDERA_CHAIN_ID);
  const alreadyVerified = existing.accounts.some(
    (addr, i) => isAddressEqual(addr, hederaAccount.address) && existing.verified[i],
  );
  if (alreadyVerified) {
    console.log("ENSIP-28 already set and verified:", JSON.stringify(existing));
    return;
  }

  const expiresAt = BigInt(Math.floor(Date.now() / 1000) + 30 * 86400);
  const signature = await hederaAccount.signTypedData({
    domain: ensip28Domain(sepolia.id),
    types: ENSIP28_TYPES,
    primaryType: "Consent",
    message: {
      node: namehash(TARGET_NAME),
      accountChainId: BigInt(HEDERA_CHAIN_ID),
      account: hederaAccount.address,
      expiresAt,
    },
  });

  const accountsValue = encodeAbiParameters([{ type: "address" }], [hederaAccount.address]);
  const proofValue = encodeAbiParameters(
    [{ type: "uint256" }, { type: "bytes" }],
    [expiresAt, signature],
  );

  const resolver = await pub.getEnsResolver({ name: TARGET_NAME });
  if (!resolver || isAddressEqual(resolver, zeroAddress)) {
    throw new Error(`${TARGET_NAME} has no resolver`);
  }

  const dns = dnsEncodeName(TARGET_NAME);
  const calls = [
    encodeFunctionData({
      abi: PERMISSIONED_RESOLVER_ABI,
      functionName: "setData",
      args: [dns, `accounts[${HEDERA_CHAIN_ID}]`, accountsValue],
    }),
    encodeFunctionData({
      abi: PERMISSIONED_RESOLVER_ABI,
      functionName: "setData",
      args: [dns, `accounts[${HEDERA_CHAIN_ID}][${hederaAccount.address.toLowerCase()}]`, proofValue],
    }),
  ];

  const { request } = await pub.simulateContract({
    account: ownerAccount,
    address: resolver,
    abi: PERMISSIONED_RESOLVER_ABI,
    functionName: "multicall",
    args: [calls],
  });
  const hash = await ownerWallet.writeContract(request);
  const rcpt = await pub.waitForTransactionReceipt({ hash });
  if (rcpt.status !== "success") {
    throw new Error(`ENSIP-28 multicall reverted: ${hash}`);
  }
  console.log(`[sepolia-tx] ENSIP-28 accounts[${HEDERA_CHAIN_ID}] set on ${TARGET_NAME}: https://sepolia.etherscan.io/tx/${hash}`);

  const verified = await verifyOwnedAccounts(pub, TARGET_NAME, HEDERA_CHAIN_ID, undefined, rcpt.blockNumber);
  console.log("Readback + ecrecover verification:", JSON.stringify(verified));
  assert.equal(verified.accounts.length, 1);
  assert.ok(isAddressEqual(verified.accounts[0], hederaAccount.address));
  assert.equal(verified.verified[0], true);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
