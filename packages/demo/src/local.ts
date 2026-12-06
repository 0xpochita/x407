// Shared by the local simulations: an anvil chain with id 296, the real contracts, and helpers to act on it.
// Public anvil test mnemonic only; time is moved with anvil's clock.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createPublicClient, createWalletClient, defineChain, getAddress, http, parseAbi, type Address, type Hex } from "viem";
import { mnemonicToAccount, type HDAccount } from "viem/accounts";

export const U = BigInt(1_000_000); // mUSD has 6 decimals
export const mUSD = (v: bigint) => `${Number(v) / 1e6}`;
export const circleAbi = parseAbi([
  "function join(uint256 stake)", "function genesis() view returns (uint64)", "function epochLength() view returns (uint64)",
  "function clearingWindow() view returns (uint64)", "function paymentWindow() view returns (uint64)", "function currentEpoch() view returns (uint64)",
  "function phaseOf(uint64 epoch) view returns (uint8)", "function settle(uint64 epoch, address creditor) returns (uint256)", "function reserveFund() view returns (uint256)",
  "function statusOf(address member) view returns (uint8)", "function stakeOf(address member) view returns (uint256)", "function headroom(address member) view returns (uint256)",
  "function remaining(uint64 epoch, address debtor, address creditor) view returns (uint256)",
  "function registerVoucher((uint64 epoch, address debtor, address creditor, uint256 cumulative, uint64 nonce) v, bytes signature)",
  "function clearCycle(uint64 epoch, address[] cycle) returns (uint256)",
  "function settleFromStake(uint64 epoch, address debtor, address creditor) returns (uint256)",
]);
export const tokenAbi = parseAbi(["function faucet(address to, uint256 amount)", "function approve(address spender, uint256 amount) returns (bool)", "function balanceOf(address) view returns (uint256)"]);
export const events = {
  voucher: "event VoucherRegistered(uint64 indexed epoch, address indexed debtor, address indexed creditor, uint256 cumulative, uint64 nonce, uint256 increase)",
  cleared: "event CycleCleared(uint64 indexed epoch, address indexed solver, address[] members, uint256 amount)",
  paid: "event Paid(uint64 indexed epoch, address indexed debtor, address indexed creditor, uint256 amount)",
  slashed: "event Slashed(uint64 indexed epoch, address indexed debtor, address indexed creditor, uint256 amount, uint256 shortfall)",
} as const;
export const eventsAbi = parseAbi([events.voucher, events.cleared, events.paid, events.slashed]);

const contracts = fileURLToPath(new URL("../../contracts", import.meta.url));
// Foundry installs to ~/.foundry/bin; put it first so another tool called `forge` on the PATH cannot shadow it.
const env = { ...process.env, PATH: `${process.env.HOME}/.foundry/bin:${process.env.PATH}` };
const MNEMONIC = "test test test test test test test test test test test junk";
export const accountAt = (i: number): HDAccount => mnemonicToAccount(MNEMONIC, { addressIndex: i });
export const keyOf = (a: HDAccount) => `0x${Buffer.from(a.getHdKey().privateKey!).toString("hex")}` as Hex;

export async function startLocal(port: number, options: { cap?: bigint } = {}) {
  const rpcUrl = `http://127.0.0.1:${port}`;
  const chain = defineChain({ id: 296, name: "Local anvil (chain id 296)", nativeCurrency: { name: "HBAR", symbol: "HBAR", decimals: 18 }, rpcUrls: { default: { http: [rpcUrl] } } });
  const reader = createPublicClient({ chain, transport: http(rpcUrl), pollingInterval: 50 }); // blocks are instant on anvil
  if (spawnSync("anvil", ["--version"], { env }).status !== 0 || !/script/.test(spawnSync("forge", ["--help"], { env, encoding: "utf8" }).stdout ?? "")) throw new Error("Foundry is required (anvil and forge). Install it from https://getfoundry.sh");
  // Chain id 296 so the EIP-712 domain of the real contracts and SDK is unchanged.
  const anvil: ChildProcess = spawn("anvil", ["--chain-id", "296", "--port", String(port), "--silent"], { stdio: "ignore", env });
  process.on("exit", () => anvil.kill());
  process.on("SIGINT", () => process.exit(130));
  for (let i = 0; i < 50; i++) {
    try {
      await reader.getChainId();
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 200));
      if (i === 49) throw new Error(`anvil did not start on port ${port} (set X407_DEMO_PORT to use another)`);
    }
  }
  const rpc = async (method: string, params: unknown[] = []) => {
    const res = (await (await fetch(rpcUrl, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json()) as { error?: { message: string } };
    if (res.error) throw new Error(res.error.message);
  };
  const deployer = accountAt(0);
  if (!existsSync(`${contracts}/lib/forge-std`)) {
    const r = spawnSync("bash", ["install-libs.sh"], { cwd: contracts, stdio: "inherit", env });
    if (r.status !== 0) throw new Error("install-libs.sh failed (it needs network access once)");
  }
  // `cap` (mUSD) raises the credit cap for the load test; everything else is the default of the live deployment.
  const r = spawnSync("forge", ["script", "script/Deploy.s.sol", "--rpc-url", rpcUrl, "--private-key", keyOf(deployer), "--broadcast", "--legacy"], { cwd: contracts, encoding: "utf8", env: options.cap ? { ...env, CAP: String(options.cap * U) } : env });
  if (r.status !== 0) throw new Error(`forge script failed:\n${(r.stdout + r.stderr).slice(-1500)}`);
  const found: Record<string, Address> = {};
  for (const m of r.stdout.matchAll(/^\s*(\w+)\s+(0x[0-9a-fA-F]{40})\s*$/gm)) found[m[1]!] = getAddress(m[2]!);
  for (const name of ["MockUSD", "X407Circle"]) if (!found[name]) throw new Error(`deploy output has no ${name}`);
  const c = found as Record<"MockUSD" | "X407Circle", Address>;

  const send = async (account: HDAccount, address: Address, abi: readonly unknown[], functionName: string, args: unknown[]) => {
    const hash = await createWalletClient({ account, chain, transport: http(rpcUrl) }).writeContract({ address, abi, functionName, args } as never);
    const receipt = await reader.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") throw new Error(`${functionName} reverted`);
    return receipt;
  };
  const read = <T,>(address: Address, abi: readonly unknown[], functionName: string, args: unknown[] = []) => reader.readContract({ address, abi, functionName, args } as never) as Promise<T>;
  const block = async () => (await reader.getBlock()).timestamp;
  const goTo = async (t: bigint) => {
    const now = await block();
    if (t > now) {
      await rpc("evm_increaseTime", [Number(t - now)]);
      await rpc("evm_mine");
    }
  };
  const [genesis, epochLength, clearingWindow, paymentWindow] = await Promise.all(["genesis", "epochLength", "clearingWindow", "paymentWindow"].map((f) => read<bigint>(c.X407Circle, circleAbi, f)));
  /** Gives an account HBAR for gas and mUSD (`stake` + `cash`, each up to the faucet cap in total), approves the circle and joins with `stake` mUSD. */
  const enroll = async (a: HDAccount, stake: bigint, cash = stake) => {
    await rpc("anvil_setBalance", [a.address, "0x56bc75e2d63100000"]); // 100 ETH-units of gas money
    await send(a, c.MockUSD, tokenAbi, "faucet", [a.address, (stake + cash) * U]); // stake plus cash for paying debts
    await send(a, c.MockUSD, tokenAbi, "approve", [c.X407Circle, stake * 1000n * U]);
    await send(a, c.X407Circle, circleAbi, "join", [stake * U]);
  };
  return { c, reader, rpc, send, read, block, goTo, enroll, deployer, genesis, epochLength, clearingWindow, paymentWindow, chainUrl: rpcUrl };
}
export type Local = Awaited<ReturnType<typeof startLocal>>;
