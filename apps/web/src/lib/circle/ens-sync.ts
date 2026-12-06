// Server-only: copy circle limits and status to <label>.credit.x407.eth (Sepolia), owner key, one multicall.
import { createWalletClient, encodeFunctionData, http, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { EngineError, PARENT } from "../data/engine";
import { dnsEncodeName, getSepoliaClient, listCreditSubnames, PERMISSIONED_RESOLVER_ABI, readTexts } from "../data/ens";
import { mirror } from "../data/hedera";
import { invalidateSnapshot } from "../data/snapshot-cache";
import { CIRCLE_KEYS, planWrites, type Write } from "./ens-plan";
import { members } from "./read";

export function setTextCalls(writes: Write[]): Hex[] {
  return writes.map((w) => encodeFunctionData({ abi: PERMISSIONED_RESOLVER_ABI, functionName: "setText", args: [dnsEncodeName(w.name), w.key, w.value] }));
}

async function pending() {
  const { members: list } = await members();
  const accounts = await Promise.all(
    list.map(async (m) => {
      const found: { account?: string } | null = await mirror(`/api/v1/accounts/${m.address}?transactions=false`);
      return { account: found?.account ?? null, status: m.status, creditLimit: m.creditLimit };
    }),
  );
  const client = getSepoliaClient();
  const names = await Promise.all(
    (await listCreditSubnames()).map(async (name) => {
      const { values } = await readTexts(client, name, ["hedera.account", CIRCLE_KEYS.limit, CIRCLE_KEYS.status]);
      return { name, hederaAccount: values["hedera.account"] ?? "", limit: values[CIRCLE_KEYS.limit] ?? "", status: values[CIRCLE_KEYS.status] ?? "" };
    }),
  );
  return planWrites(accounts, names);
}

export async function syncCircleEns() {
  // A bounded batch keeps the transaction and the request small; the next call picks up the rest.
  const all = await pending();
  const writes = all.slice(0, 20);
  if (!writes.length) return { written: [], left: 0 };
  const key = process.env.X407_OWNER_PK as Hex | undefined;
  if (!key) throw new EngineError("X407_OWNER_PK is not configured", 503);
  const client = getSepoliaClient();
  const resolver = await client.getEnsResolver({ name: PARENT });
  const account = privateKeyToAccount(key);
  const wallet = createWalletClient({ account, chain: sepolia, transport: http(process.env.SEPOLIA_RPC_URL) });
  const { request } = await client.simulateContract({ address: resolver, abi: PERMISSIONED_RESOLVER_ABI, functionName: "multicall", args: [setTextCalls(writes)], account });
  const txHash = await wallet.writeContract(request);
  invalidateSnapshot(); // the records changed on chain, whatever the receipt says
  const receipt = await client.waitForTransactionReceipt({ hash: txHash, pollingInterval: 1_000 });
  if (receipt.status !== "success") throw new Error(`ENS multicall reverted: ${txHash}`);
  return { written: writes, txHash, left: all.length - writes.length };
}
