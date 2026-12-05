import {
  createPublicClient,
  http,
  keccak256,
  toHex,
} from "../../apps/web/node_modules/viem";
import { privateKeyToAccount } from "../../apps/web/node_modules/viem/accounts";
import { sepolia } from "../../apps/web/node_modules/viem/chains";
import {
  KEYS,
  PERMISSIONED_RESOLVER_ABI,
  dnsEncodeName,
  urErrorName,
} from "../../apps/web/src/lib/data/ens";

function requireEnv(name: string): string {
  const val = process.env[name]?.trim();
  if (!val) throw new Error(`${name} is not set`);
  return val;
}

async function main() {
  const rpcUrl = requireEnv("SEPOLIA_RPC_URL");
  const agentPkRaw = requireEnv("X407_AGENT_PK");
  const agentPk = (agentPkRaw.startsWith("0x") ? agentPkRaw : `0x${agentPkRaw}`) as `0x${string}`;
  const agent = privateKeyToAccount(agentPk);
  const pub = createPublicClient({ chain: sepolia, transport: http(rpcUrl) });
  const parent = process.env.X407_CREDIT_PARENT?.trim() || "credit.x407.eth";
  const creditResolver = await pub.getEnsResolver({ name: parent });
  const ROLE_SET_TEXT = BigInt(1) << BigInt(4);

  console.log("Credit resolver:", creditResolver);
  console.log("Agent address:", agent.address);

  for (const key of [KEYS.limit, KEYS.score, KEYS.status, KEYS.hederaAccount, KEYS.context]) {
    const allowed = await pub.readContract({
      address: creditResolver,
      abi: PERMISSIONED_RESOLVER_ABI,
      functionName: "hasRoles",
      args: [BigInt(keccak256(toHex(key))), ROLE_SET_TEXT, agent.address],
    });
    console.log(`hasRoles(ROLE_SET_TEXT, "${key}") = ${allowed}`);
  }

  try {
    await pub.simulateContract({
      account: agent,
      address: creditResolver,
      abi: PERMISSIONED_RESOLVER_ABI,
      functionName: "setText",
      args: [dnsEncodeName(`eac-demo.${parent}`), KEYS.hederaAccount, "0.0.9999"],
    });
    throw new Error("Expected EACUnauthorizedAccountRoles revert");
  } catch (err) {
    const name = urErrorName(err);
    console.log("Simulated unauthorized write reverted with:", name ?? String(err));
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
