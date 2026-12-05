import {
  createPublicClient,
  createWalletClient,
  encodeFunctionData,
  http,
  isAddressEqual,
  zeroAddress,
  type Hex,
} from "../../apps/web/node_modules/viem";
import { privateKeyToAccount } from "../../apps/web/node_modules/viem/accounts";
import { sepolia } from "../../apps/web/node_modules/viem/chains";
import {
  KEYS,
  PERMISSIONED_RESOLVER_ABI,
  dnsEncodeName,
  getAgentIdentity,
} from "../../apps/web/src/lib/data/ens";

function requireEnv(name: string): string {
  const val = process.env[name]?.trim();
  if (!val) throw new Error(`${name} is not set`);
  return val;
}

function parseUrlArg(): { baseUrl: string; skipProbe: boolean } {
  const args = process.argv.slice(2);
  let url = process.env.X407_PROD_URL?.trim() || "https://x407-live.vercel.app";
  let skipProbe = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--url" && args[i + 1]) {
      url = args[++i].trim();
    } else if (args[i] === "--skip-probe") {
      skipProbe = true;
    }
  }
  const parsed = new URL(url);
  if (parsed.protocol !== "https:") {
    throw new Error(`Production URL must use https:// (got ${url})`);
  }
  return { baseUrl: parsed.origin, skipProbe };
}

async function probeMcp(mcpUrl: string) {
  const res = await fetch(mcpUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "check_credit", arguments: { name: "borrower" } },
    }),
  });
  if (!res.ok) {
    throw new Error(`Live MCP probe failed (${res.status}) at ${mcpUrl}`);
  }
  const body = (await res.json()) as { result?: { isError?: boolean; content?: Array<{ text?: string }> }; error?: unknown };
  if (body.error || body.result?.isError || !body.result?.content?.[0]?.text) {
    throw new Error(`Unexpected MCP check_credit response from ${mcpUrl}: ${JSON.stringify(body)}`);
  }
  console.log(`Live MCP check_credit probe OK at ${mcpUrl}`);
}

async function main() {
  const { baseUrl, skipProbe } = parseUrlArg();
  const webUrl = baseUrl;
  const mcpUrl = `${baseUrl}/api/mcp`;

  // PRD F11.6: only publish agent-endpoint[mcp] once the live deployment answers check_credit.
  if (!skipProbe) {
    await probeMcp(mcpUrl);
  }

  const sepoliaRpc = requireEnv("SEPOLIA_RPC_URL");
  const ownerPkRaw = requireEnv("X407_OWNER_PK");
  const ownerPk = (ownerPkRaw.startsWith("0x") ? ownerPkRaw : `0x${ownerPkRaw}`) as Hex;
  const ownerAccount = privateKeyToAccount(ownerPk);

  const pub = createPublicClient({ chain: sepolia, transport: http(sepoliaRpc) });
  const ownerWallet = createWalletClient({
    account: ownerAccount,
    chain: sepolia,
    transport: http(sepoliaRpc),
  });

  const targetName = "agent.credit.x407.eth";
  const resolver = await pub.getEnsResolver({ name: targetName });
  if (!resolver || isAddressEqual(resolver, zeroAddress)) {
    throw new Error(`${targetName} has no resolver`);
  }

  const dns = dnsEncodeName(targetName);
  const calls = [
    encodeFunctionData({
      abi: PERMISSIONED_RESOLVER_ABI,
      functionName: "setText",
      args: [dns, KEYS.endpointWeb, webUrl],
    }),
    encodeFunctionData({
      abi: PERMISSIONED_RESOLVER_ABI,
      functionName: "setText",
      args: [dns, KEYS.endpointMcp, mcpUrl],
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
    throw new Error(`set-endpoints multicall reverted: ${hash}`);
  }

  console.log(`[sepolia-tx] ${targetName} endpoints updated: https://sepolia.etherscan.io/tx/${hash}`);
  const id = await getAgentIdentity(targetName, { client: pub });
  console.log("Verified endpoints:", JSON.stringify(id?.endpoints));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
