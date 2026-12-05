// Server-only: agent identity records of agent.credit.x407.eth (ENSIP-25, 28, 31), as read from ENS.
import { createPublicClient, http, parseAbi, type Hex } from "viem";
import { erc7930, type AgentIdentitySummary } from "./ens";
import type { SelfIdentity } from "./types";

/** ENSIP-25 is two-way: the ERC-8004 registration file must name the ENS name and agentId back. */
export function registryPointsBack(uri: string, name: string, agentId: number) {
  const b64 = /^data:application\/json;base64,(.+)$/.exec(uri)?.[1];
  if (!b64) return false;
  try {
    const file = JSON.parse(Buffer.from(b64, "base64").toString("utf8"));
    return (
      !!file.services?.some((s: { name?: string; endpoint?: string }) => s.name === "ENS" && s.endpoint === name) &&
      !!file.registrations?.some((r: { agentId?: number }) => Number(r.agentId) === agentId)
    );
  } catch {
    return false;
  }
}

export async function readRegistrationUri(registry: Hex, agentId: number) {
  const client = createPublicClient({ transport: http(process.env.HEDERA_RPC_URL || "https://testnet.hashio.io/api", { timeout: 5_000 }) });
  return client.readContract({ address: registry, abi: parseAbi(["function tokenURI(uint256) view returns (string)"]), functionName: "tokenURI", args: [BigInt(agentId)] });
}

const CHAINS: Record<string, string> = { "296": "HBAR on Hedera testnet" };

export function selfIdentity(id: AgentIdentitySummary, registry: Hex, agentId: number | null, pointsBack: boolean): SelfIdentity {
  const owned = id.ownedAccountsProofs;
  return {
    ...(agentId && id.erc8004Verified && { registration: { key: `agent-registration[${erc7930(296, registry)}][${agentId}]`, agentId, verified: pointsBack } }),
    ...(id.paymentPreference.length && {
      paymentPreference: id.paymentPreference
        .map((p) => `${(!p.address && CHAINS[String(p.chainId)]) || p.address || "native"} (eip155:${p.chainId})`)
        .join(", "),
    }),
    ...(owned && { ownedAccounts: owned.accounts.map((address, i) => ({ address, verified: owned.verified[i] })) }),
  };
}
