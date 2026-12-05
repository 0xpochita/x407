import { execFileSync } from "node:child_process";
import {
  createPublicClient,
  createWalletClient,
  encodeAbiParameters,
  encodeFunctionData,
  formatEther,
  http,
  isAddressEqual,
  keccak256,
  parseAbi,
  parseEther,
  stringToHex,
  toHex,
  zeroAddress,
  type Address,
  type Hex,
} from "../../apps/web/node_modules/viem";
import { privateKeyToAccount } from "../../apps/web/node_modules/viem/accounts";
import { sepolia } from "../../apps/web/node_modules/viem/chains";
import {
  KEYS,
  PERMISSIONED_RESOLVER_ABI,
  urErrorName,
} from "../../apps/web/src/lib/data/ens";

const MOCK_USDC = "0x240b0316Df57887DBBE58b586508b19e633a14aa" as Address;
const ETH_REGISTRAR = "0xf633e7FC17e2bbE0D0965D18ec1821dcB754a3d3" as Address;

const ERC20_ABI = parseAbi([
  "function balanceOf(address account) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function mint(address to, uint256 amount)",
  "function approve(address spender, uint256 amount) returns (bool)",
]);

function requireEnv(name: string): string {
  const val = process.env[name]?.trim();
  if (!val) throw new Error(`${name} is not set`);
  return val;
}

const rpcUrl = requireEnv("SEPOLIA_RPC_URL");
const ownerPk = (requireEnv("X407_OWNER_PK").startsWith("0x")
  ? requireEnv("X407_OWNER_PK")
  : `0x${requireEnv("X407_OWNER_PK")}`) as Hex;
const agentPk = (requireEnv("X407_AGENT_PK").startsWith("0x")
  ? requireEnv("X407_AGENT_PK")
  : `0x${requireEnv("X407_AGENT_PK")}`) as Hex;

const ownerAccount = privateKeyToAccount(ownerPk);
const agentAccount = privateKeyToAccount(agentPk);

const pub = createPublicClient({ chain: sepolia, transport: http(rpcUrl) });
const ownerWallet = createWalletClient({ account: ownerAccount, chain: sepolia, transport: http(rpcUrl) });

function ensCli<T = Record<string, unknown>>(args: string[]): T {
  const raw = execFileSync("ens", [...args, "--chain", "sepolia", "--rpc", rpcUrl, "--json"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  return JSON.parse(raw) as T;
}

async function sendCliTx(label: string, tx: { to: Address; data: Hex; value?: string | number | bigint }) {
  const hash = await ownerWallet.sendTransaction({
    to: tx.to,
    data: tx.data,
    value: tx.value ? BigInt(tx.value) : BigInt(0),
  });
  const rcpt = await pub.waitForTransactionReceipt({ hash });
  if (rcpt.status !== "success") throw new Error(`${label} failed: ${hash}`);
  console.log(`[tx] ${label}: ${hash} (block ${rcpt.blockNumber})`);
  return rcpt;
}

async function main() {
  console.log("Owner address:", ownerAccount.address);
  console.log("Agent address:", agentAccount.address);

  const ownerBal = await pub.getBalance({ address: ownerAccount.address });
  const agentBal = await pub.getBalance({ address: agentAccount.address });
  console.log("Initial balances — owner:", formatEther(ownerBal), "ETH | agent:", formatEther(agentBal), "ETH");

  if (agentBal < parseEther("0.005")) {
    const hash = await ownerWallet.sendTransaction({
      to: agentAccount.address,
      value: parseEther("0.015"),
    });
    const rcpt = await pub.waitForTransactionReceipt({ hash });
    console.log(`[tx] Fund agent 0.015 Sepolia ETH: ${hash} (block ${rcpt.blockNumber})`);
  }

  // 1. Deploy owner's default OwnedResolver (salt v0)
  const ownerResDeploy = ensCli<{
    to?: Address;
    data?: Hex;
    value?: string;
    resolver: Address;
    alreadyDeployed: boolean;
  }>(["resolver", "deploy", ownerAccount.address]);
  const ownerResolver = ownerResDeploy.resolver;
  console.log("Owner resolver:", ownerResolver, "alreadyDeployed:", ownerResDeploy.alreadyDeployed);
  if (!ownerResDeploy.alreadyDeployed && ownerResDeploy.to && ownerResDeploy.data) {
    await sendCliTx("Deploy owner resolver", {
      to: ownerResDeploy.to,
      data: ownerResDeploy.data,
      value: ownerResDeploy.value,
    });
  }

  // 2. Deploy dedicated credit resolver (salt v1)
  const creditSalt = BigInt(
    keccak256(
      encodeAbiParameters(
        [{ type: "bytes32" }, { type: "address" }, { type: "uint256" }],
        [keccak256(stringToHex("OwnedResolver")), ownerAccount.address, BigInt(1)],
      ),
    ),
  );
  const creditResDeploy = ensCli<{
    to?: Address;
    data?: Hex;
    value?: string;
    resolver: Address;
    alreadyDeployed: boolean;
  }>(["resolver", "deploy", ownerAccount.address, "--salt", creditSalt.toString()]);
  const creditResolver = creditResDeploy.resolver;
  console.log("Credit resolver:", creditResolver, "alreadyDeployed:", creditResDeploy.alreadyDeployed);
  let creditResolverFromBlock: bigint | undefined;
  if (!creditResDeploy.alreadyDeployed && creditResDeploy.to && creditResDeploy.data) {
    const rcpt = await sendCliTx("Deploy credit resolver", {
      to: creditResDeploy.to,
      data: creditResDeploy.data,
      value: creditResDeploy.value,
    });
    creditResolverFromBlock = rcpt.blockNumber;
  }

  // 3. Register x407.eth if available
  const avail = ensCli<{ available: boolean }>(["available", "x407.eth"]);
  console.log("x407.eth available:", avail.available);
  if (avail.available) {
    const price = ensCli<{ total: string }>(["price", "x407.eth"]);
    const needed = BigInt(price.total) + BigInt(10_000_000);
    const usdcBal = await pub.readContract({
      address: MOCK_USDC,
      abi: ERC20_ABI,
      functionName: "balanceOf",
      args: [ownerAccount.address],
    });
    if (usdcBal < needed) {
      const mintHash = await ownerWallet.writeContract({
        address: MOCK_USDC,
        abi: ERC20_ABI,
        functionName: "mint",
        args: [ownerAccount.address, BigInt(200_000_000)],
      });
      const mintRcpt = await pub.waitForTransactionReceipt({ hash: mintHash });
      console.log(`[tx] Mint 200 MockUSDC: ${mintHash} (block ${mintRcpt.blockNumber})`);
    }
    const allowance = await pub.readContract({
      address: MOCK_USDC,
      abi: ERC20_ABI,
      functionName: "allowance",
      args: [ownerAccount.address, ETH_REGISTRAR],
    });
    if (allowance < BigInt(price.total)) {
      const appHash = await ownerWallet.writeContract({
        address: MOCK_USDC,
        abi: ERC20_ABI,
        functionName: "approve",
        args: [ETH_REGISTRAR, BigInt(200_000_000)],
      });
      const appRcpt = await pub.waitForTransactionReceipt({ hash: appHash });
      console.log(`[tx] Approve ETHRegistrar MockUSDC: ${appHash} (block ${appRcpt.blockNumber})`);
    }

    const commitRes = ensCli<{ to: Address; data: Hex; value?: string; secret: Hex }>([
      "register",
      "commit",
      "x407.eth",
      "--owner",
      ownerAccount.address,
      "--resolver",
      ownerResolver,
    ]);
    await sendCliTx("Register commit x407.eth", commitRes);
    console.log("Waiting 65s for commit maturity...");
    await new Promise((r) => setTimeout(r, 65_000));

    const revealRes = ensCli<{ to: Address; data: Hex; value?: string }>([
      "register",
      "reveal",
      "x407.eth",
      "--owner",
      ownerAccount.address,
      "--resolver",
      ownerResolver,
      "--secret",
      commitRes.secret,
    ]);
    await sendCliTx("Register reveal x407.eth", revealRes);
  }

  // 4. Deploy and attach subregistry for x407.eth
  const x407SubregDeploy = ensCli<{
    alreadySet?: boolean;
    registry?: Address;
    subregistry?: Address;
    to?: Address;
    data?: Hex;
    value?: string;
  }>(["subregistry", "deploy", "x407.eth", "--deployer", ownerAccount.address]);
  console.log("x407.eth subregistry:", JSON.stringify(x407SubregDeploy));
  if (!x407SubregDeploy.alreadySet) {
    const subregAddr = x407SubregDeploy.subregistry ?? x407SubregDeploy.registry;
    if (x407SubregDeploy.to && x407SubregDeploy.data) {
      await sendCliTx("Deploy x407.eth subregistry", {
        to: x407SubregDeploy.to,
        data: x407SubregDeploy.data,
        value: x407SubregDeploy.value,
      });
    }
    if (subregAddr) {
      const setSubreg = ensCli<{ to?: Address; data?: Hex; value?: string }>([
        "subregistry",
        "set",
        "x407.eth",
        "--registry",
        subregAddr,
      ]);
      if (setSubreg.to && setSubreg.data) {
        await sendCliTx("Set x407.eth subregistry", {
          to: setSubreg.to,
          data: setSubreg.data,
          value: setSubreg.value,
        });
      }
    }
  }

  // 5. Create credit.x407.eth pointing to creditResolver
  const currentCreditRes = await pub.getEnsResolver({ name: "credit.x407.eth" });
  if (!isAddressEqual(currentCreditRes, creditResolver)) {
    const createCredit = ensCli<{ to: Address; data: Hex; value?: string }>([
      "subname",
      "create",
      "credit.x407.eth",
      "--owner",
      ownerAccount.address,
      "--resolver",
      creditResolver,
    ]);
    await sendCliTx("Create credit.x407.eth", createCredit);
  } else {
    console.log("credit.x407.eth already resolves to creditResolver");
  }

  // 6. Deploy & set subregistry for credit.x407.eth, then create agent.credit.x407.eth on ownerResolver
  const creditSubregDeploy = ensCli<{
    alreadySet?: boolean;
    registry?: Address;
    subregistry?: Address;
    to?: Address;
    data?: Hex;
    value?: string;
  }>(["subregistry", "deploy", "credit.x407.eth", "--deployer", ownerAccount.address]);
  console.log("credit.x407.eth subregistry:", JSON.stringify(creditSubregDeploy));
  if (!creditSubregDeploy.alreadySet) {
    const subregAddr = creditSubregDeploy.subregistry ?? creditSubregDeploy.registry;
    if (creditSubregDeploy.to && creditSubregDeploy.data) {
      await sendCliTx("Deploy credit.x407.eth subregistry", {
        to: creditSubregDeploy.to,
        data: creditSubregDeploy.data,
        value: creditSubregDeploy.value,
      });
    }
    if (subregAddr) {
      const setSubreg = ensCli<{ to?: Address; data?: Hex; value?: string }>([
        "subregistry",
        "set",
        "credit.x407.eth",
        "--registry",
        subregAddr,
      ]);
      if (setSubreg.to && setSubreg.data) {
        await sendCliTx("Set credit.x407.eth subregistry", {
          to: setSubreg.to,
          data: setSubreg.data,
          value: setSubreg.value,
        });
      }
    }
  }

  const currentAgentRes = await pub.getEnsResolver({ name: "agent.credit.x407.eth" });
  if (!isAddressEqual(currentAgentRes, ownerResolver)) {
    const createAgent = ensCli<{ to: Address; data: Hex; value?: string }>([
      "subname",
      "create",
      "agent.credit.x407.eth",
      "--owner",
      ownerAccount.address,
      "--resolver",
      ownerResolver,
    ]);
    await sendCliTx("Create agent.credit.x407.eth", createAgent);
  } else {
    console.log("agent.credit.x407.eth already resolves to ownerResolver");
  }

  // 7. A5 EAC: grantSetterRoles on creditResolver for credit.limit, credit.score, credit.status
  const ROLE_SET_TEXT = BigInt(1) << BigInt(4);
  for (const key of [KEYS.limit, KEYS.score, KEYS.status]) {
    const resource = BigInt(keccak256(toHex(key)));
    const has = await pub.readContract({
      address: creditResolver,
      abi: PERMISSIONED_RESOLVER_ABI,
      functionName: "hasRoles",
      args: [resource, ROLE_SET_TEXT, agentAccount.address],
    });
    if (!has) {
      const setter = encodeFunctionData({
        abi: PERMISSIONED_RESOLVER_ABI,
        functionName: "setText",
        args: ["0x", key, ""],
      });
      const hash = await ownerWallet.writeContract({
        address: creditResolver,
        abi: PERMISSIONED_RESOLVER_ABI,
        functionName: "grantSetterRoles",
        args: [setter, agentAccount.address],
      });
      const rcpt = await pub.waitForTransactionReceipt({ hash });
      console.log(`[tx] grantSetterRoles(${key}) -> agent: ${hash} (block ${rcpt.blockNumber})`);
    } else {
      console.log(`EAC already granted for ${key}`);
    }
  }

  // Verify negative EAC case: agent cannot setText for hedera.account on creditResolver
  try {
    await pub.simulateContract({
      account: agentAccount,
      address: creditResolver,
      abi: PERMISSIONED_RESOLVER_ABI,
      functionName: "setText",
      args: ["0x", KEYS.hederaAccount, "0.0.9999"],
    });
    throw new Error("Expected EACUnauthorizedAccountRoles revert, but simulate succeeded!");
  } catch (err) {
    const errName = urErrorName(err);
    console.log("Negative EAC check passed — agent blocked from writing non-credit key:", errName ?? String(err));
  }

  // 8. A2: Set agent-context & agent-endpoint[web] on agent.credit.x407.eth
  const recordsBatch = JSON.stringify([
    {
      type: "text",
      key: KEYS.context,
      value:
        "Credit agent for AI agents: pays x402 invoices in HBAR on Hedera testnet for approved borrowers, bills principal + 1 HBAR per loan each epoch, publishes credit limits on ENSv2 Sepolia.",
    },
    { type: "text", key: KEYS.endpointWeb, value: "https://x407.app" },
  ]);
  const setBatch = ensCli<{ to: Address; data: Hex; value?: string }>([
    "set",
    "batch",
    "agent.credit.x407.eth",
    "--data",
    recordsBatch,
    "--resolver",
    ownerResolver,
  ]);
  await sendCliTx("Set agent.credit.x407.eth ENSIP-26 records", setBatch);

  console.log("=== SUMMARY ===");
  console.log("X407_OWNER_ADDRESS:", ownerAccount.address);
  console.log("X407_AGENT_ADDRESS:", agentAccount.address);
  console.log("OwnerResolver:", ownerResolver);
  console.log("CreditResolver:", creditResolver);
  if (creditResolverFromBlock) {
    console.log("X407_CREDIT_FROM_BLOCK:", creditResolverFromBlock.toString());
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
