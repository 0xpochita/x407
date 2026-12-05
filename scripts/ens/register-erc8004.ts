import { execFileSync } from "node:child_process";
import {
  createPublicClient,
  createWalletClient,
  http,
  parseAbi,
  parseEventLogs,
  type Address,
  type Hex,
} from "../../apps/web/node_modules/viem";
import { privateKeyToAccount } from "../../apps/web/node_modules/viem/accounts";
import { hederaTestnet, sepolia } from "../../apps/web/node_modules/viem/chains";
import { erc7930 } from "../../apps/web/src/lib/data/ens";

const IDENTITY_REGISTRY = "0x8004A818BFB912233c491871b3d84c89A494BD9e" as Address;

const IDENTITY_ABI = parseAbi([
  "function register() returns (uint256)",
  "function setAgentURI(uint256 agentId, string newURI)",
  "function tokenURI(uint256 agentId) view returns (string)",
  "event Registered(uint256 indexed agentId, string agentURI, address indexed owner)",
]);

function requireEnv(name: string): string {
  const val = process.env[name]?.trim();
  if (!val) throw new Error(`${name} is not set`);
  return val;
}

async function main() {
  const sepoliaRpc = requireEnv("SEPOLIA_RPC_URL");
  const ownerPkRaw = requireEnv("X407_OWNER_PK");
  const ownerPk = (ownerPkRaw.startsWith("0x") ? ownerPkRaw : `0x${ownerPkRaw}`) as Hex;
  const hederaAccountId = requireEnv("HEDERA_ACCOUNT_ID");
  const hederaPkRaw = requireEnv("HEDERA_PRIVATE_KEY");
  const hederaPk = (hederaPkRaw.startsWith("0x") ? hederaPkRaw : `0x${hederaPkRaw}`) as Hex;
  const hederaRpc = process.env.HEDERA_RPC_URL?.trim() || "https://testnet.hashio.io/api";
  const webEndpoint = process.env.X407_WEB_URL?.trim() || "https://x407.app";
  const mcpEndpoint = process.env.X407_MCP_URL?.trim();

  const hederaPub = createPublicClient({ chain: hederaTestnet, transport: http(hederaRpc) });
  const hederaWallet = createWalletClient({
    account: privateKeyToAccount(hederaPk),
    chain: hederaTestnet,
    transport: http(hederaRpc),
  });

  // 1. Mint ERC-8004 agent NFT on Hedera testnet (chain 296) if ERC8004_AGENT_ID not already provided
  let agentId = process.env.ERC8004_AGENT_ID?.trim();
  if (!agentId) {
    const mintHash = await hederaWallet.writeContract({
      address: IDENTITY_REGISTRY,
      abi: IDENTITY_ABI,
      functionName: "register",
    });
    const mintRcpt = await hederaPub.waitForTransactionReceipt({ hash: mintHash });
    if (mintRcpt.status !== "success") throw new Error(`ERC-8004 register failed: ${mintHash}`);
    const logs = parseEventLogs({ abi: IDENTITY_ABI, logs: mintRcpt.logs, eventName: "Registered" });
    agentId = logs[0].args.agentId.toString();
    console.log(`[hedera-tx] ERC-8004 register() agentId=${agentId}: https://hashscan.io/testnet/transaction/${mintHash}`);

    const registrationJson = {
      type: "https://eips.ethereum.org/EIPS/eip-8004#registration-v1",
      name: "x407",
      description:
        "Credit agent for AI agents: pays x402 invoices in HBAR on Hedera testnet for approved borrowers, bills principal + 1 HBAR per loan each epoch.",
      services: [
        { name: "web", endpoint: webEndpoint },
        ...(mcpEndpoint ? [{ name: "mcp", endpoint: mcpEndpoint }] : []),
        { name: "ENS", endpoint: "agent.credit.x407.eth", version: "v1" },
      ],
      x402Support: false,
      active: true,
      registrations: [
        {
          agentId: Number(agentId),
          agentRegistry: `eip155:296:${IDENTITY_REGISTRY}`,
        },
      ],
      supportedTrust: ["reputation"],
    };
    const dataUri = `data:application/json;base64,${Buffer.from(JSON.stringify(registrationJson)).toString("base64")}`;
    const uriHash = await hederaWallet.writeContract({
      address: IDENTITY_REGISTRY,
      abi: IDENTITY_ABI,
      functionName: "setAgentURI",
      args: [BigInt(agentId), dataUri],
    });
    const uriRcpt = await hederaPub.waitForTransactionReceipt({ hash: uriHash });
    if (uriRcpt.status !== "success") throw new Error(`setAgentURI failed: ${uriHash}`);
    console.log(`[hedera-tx] setAgentURI(): https://hashscan.io/testnet/transaction/${uriHash}`);
  } else {
    console.log(`Using existing ERC8004_AGENT_ID=${agentId}`);
  }

  // 2. Write ENSIP-25 + hedera.account (+ optional agent-endpoint[mcp]) on agent.credit.x407.eth
  const ensip25Key = `agent-registration[${erc7930(296, IDENTITY_REGISTRY)}][${agentId}]`;
  const ops: Array<{ type: "text"; key: string; value: string }> = [
    { type: "text", key: "hedera.account", value: hederaAccountId },
    { type: "text", key: ensip25Key, value: "1" },
  ];
  if (mcpEndpoint) {
    ops.push({ type: "text", key: "agent-endpoint[mcp]", value: mcpEndpoint });
  }

  const batchOut = JSON.parse(
    execFileSync(
      "ens",
      [
        "set",
        "batch",
        "agent.credit.x407.eth",
        "--data",
        JSON.stringify(ops),
        "--chain",
        "sepolia",
        "--rpc",
        sepoliaRpc,
        "--json",
      ],
      { encoding: "utf8" },
    ),
  ) as { to: Address; data: Hex; value?: string };

  const sepoliaPub = createPublicClient({ chain: sepolia, transport: http(sepoliaRpc) });
  const sepoliaOwner = createWalletClient({
    account: privateKeyToAccount(ownerPk),
    chain: sepolia,
    transport: http(sepoliaRpc),
  });
  const ensHash = await sepoliaOwner.sendTransaction({
    to: batchOut.to,
    data: batchOut.data,
    value: batchOut.value ? BigInt(batchOut.value) : BigInt(0),
  });
  const ensRcpt = await sepoliaPub.waitForTransactionReceipt({ hash: ensHash });
  if (ensRcpt.status !== "success") throw new Error(`ENSIP-25 batch failed: ${ensHash}`);
  console.log(`[sepolia-tx] ENSIP-25 + hedera.account set: https://sepolia.etherscan.io/tx/${ensHash}`);
  console.log("ERC8004_AGENT_ID=", agentId);
  console.log("ENSIP25_KEY=", ensip25Key);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
