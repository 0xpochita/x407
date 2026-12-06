// One-command local demo: anvil + the real contracts + the real solver. Run with `pnpm demo:local` from the repository root.
// Needs Foundry (anvil, forge). Uses the public anvil test mnemonic, no real keys. Time is moved with anvil's clock, so the
// five-minute epochs take seconds. Throws (exit code 1) if any number differs from what the protocol must produce.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { signVoucher } from "@x407/sdk/barter";
import { chainCircle } from "@x407/solver/chain";
import { runOnce } from "@x407/solver/run";
import { createPublicClient, createWalletClient, defineChain, getAddress, http, parseAbi, parseAbiItem, type Address, type Hex } from "viem";
import { mnemonicToAccount } from "viem/accounts";

const PORT = Number(process.env.X407_DEMO_PORT) || 18546;
const RPC = `http://127.0.0.1:${PORT}`;
const contracts = fileURLToPath(new URL("../../contracts", import.meta.url));
const U = BigInt(1_000_000); // mUSD has 6 decimals
const chain = defineChain({ id: 296, name: "Local anvil (chain id 296)", nativeCurrency: { name: "HBAR", symbol: "HBAR", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } });
const reader = createPublicClient({ chain, transport: http(RPC), pollingInterval: 50 }); // blocks are instant on anvil

const circleAbi = parseAbi([
  "function join(uint256 stake)", "function genesis() view returns (uint64)", "function epochLength() view returns (uint64)",
  "function clearingWindow() view returns (uint64)", "function paymentWindow() view returns (uint64)", "function currentEpoch() view returns (uint64)",
  "function phaseOf(uint64 epoch) view returns (uint8)", "function settle(uint64 epoch, address creditor) returns (uint256)", "function reserveFund() view returns (uint256)",
  "function registerVoucher((uint64 epoch, address debtor, address creditor, uint256 cumulative, uint64 nonce) v, bytes signature)",
  "function edge(uint64 epoch, address debtor, address creditor) view returns ((uint256 cumulative, uint256 cleared, uint256 paid, uint64 nonce))",
]);
const tokenAbi = parseAbi(["function faucet(address to, uint256 amount)", "function approve(address spender, uint256 amount) returns (bool)", "function balanceOf(address) view returns (uint256)"]);
const nftAbi = parseAbi(["function mint(address to, uint256 tokenId)", "function approve(address to, uint256 tokenId)", "function ownerOf(uint256 tokenId) view returns (address)"]);
const escrowAbi = parseAbi([
  "function lockAsset(address buyer, address asset, uint8 kind, uint256 tokenId, uint256 amount, uint256 price, uint64 epoch) returns (uint256)",
  "function completeEscrow(uint256 dealId)", "function isPaid(uint256 dealId) view returns (bool)",
]);
const events = {
  voucher: parseAbiItem("event VoucherRegistered(uint64 indexed epoch, address indexed debtor, address indexed creditor, uint256 cumulative, uint64 nonce, uint256 increase)"),
  cleared: parseAbiItem("event CycleCleared(uint64 indexed epoch, address indexed solver, address[] members, uint256 amount)"),
  paid: parseAbiItem("event Paid(uint64 indexed epoch, address indexed debtor, address indexed creditor, uint256 amount)"),
};

const log = (m: string) => console.log(m);
const mUSD = (v: bigint) => `${Number(v) / 1e6} mUSD`;
function check(ok: boolean, what: string) {
  if (!ok) throw new Error(`Check failed: ${what}`);
  log(`  ok  ${what}`);
}
async function rpc(method: string, params: unknown[] = []) {
  const res = (await (await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json()) as { error?: { message: string } };
  if (res.error) throw new Error(res.error.message);
}
/** Moves the chain clock forward and mines a block (the contract reads block time). */
async function advance(seconds: number) {
  await rpc("evm_increaseTime", [seconds]);
  await rpc("evm_mine");
}

// Foundry installs to ~/.foundry/bin; put it first so another tool called `forge` on the PATH cannot shadow it.
const env = { ...process.env, PATH: `${process.env.HOME}/.foundry/bin:${process.env.PATH}` };
let anvil: ChildProcess | undefined;
const stop = () => anvil?.kill();
process.on("exit", stop);
process.on("SIGINT", () => process.exit(130));

async function startAnvil() {
  if (spawnSync("anvil", ["--version"], { env }).status !== 0 || !/script/.test(spawnSync("forge", ["--help"], { env, encoding: "utf8" }).stdout ?? "")) throw new Error("Foundry is required (anvil and forge). Install it from https://getfoundry.sh");
  // Chain id 296 so the EIP-712 domain of the real contracts and SDK is unchanged.
  anvil = spawn("anvil", ["--chain-id", "296", "--port", String(PORT), "--silent"], { stdio: "ignore", env });
  for (let i = 0; i < 50; i++) {
    try {
      await reader.getChainId();
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  throw new Error(`anvil did not start on port ${PORT} (set X407_DEMO_PORT to use another)`);
}

function deploy(deployerKey: Hex) {
  if (!existsSync(`${contracts}/lib/forge-std`)) {
    log("Installing forge-std and OpenZeppelin (once)...");
    const r = spawnSync("bash", ["install-libs.sh"], { cwd: contracts, stdio: "inherit", env });
    if (r.status !== 0) throw new Error("install-libs.sh failed (it needs network access once)");
  }
  const r = spawnSync("forge", ["script", "script/Deploy.s.sol", "--rpc-url", RPC, "--private-key", deployerKey, "--broadcast", "--legacy"], { cwd: contracts, encoding: "utf8", env });
  if (r.status !== 0) throw new Error(`forge script failed:\n${(r.stdout + r.stderr).slice(-1500)}`);
  const found: Record<string, Address> = {};
  for (const m of r.stdout.matchAll(/^\s*(\w+)\s+(0x[0-9a-fA-F]{40})\s*$/gm)) found[m[1]!] = getAddress(m[2]!);
  for (const name of ["MockUSD", "X407Circle", "MockAsset721", "AssetEscrow"]) if (!found[name]) throw new Error(`deploy output has no ${name}`);
  return found as Record<"MockUSD" | "X407Circle" | "MockAsset721" | "AssetEscrow", Address>;
}

async function main() {
  const t0 = Date.now();
  const mnemonic = "test test test test test test test test test test test junk"; // the public anvil mnemonic
  const [deployer, alice, bob, carol, dave] = [0, 1, 2, 3, 4].map((i) => mnemonicToAccount(mnemonic, { addressIndex: i }));
  const names = new Map([alice, bob, carol, dave].map((a, i) => [a.address, ["alice", "bob", "carol", "dave"][i]!]));
  const who = (a: string) => names.get(getAddress(a)) ?? a;

  log("1. Start a local chain and deploy MockUSD, X407Circle, the escrow and an NFT contract");
  await startAnvil();
  const key = Buffer.from(deployer.getHdKey().privateKey!).toString("hex");
  const c = deploy(`0x${key}`);
  const wallet = (account: typeof alice) => createWalletClient({ account, chain, transport: http(RPC) });
  async function send(account: typeof alice, address: Address, abi: readonly unknown[], functionName: string, args: unknown[]) {
    const hash = await wallet(account).writeContract({ address, abi, functionName, args } as never);
    const receipt = await reader.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") throw new Error(`${functionName} reverted`);
    return hash;
  }
  const read = <T,>(address: Address, abi: readonly unknown[], functionName: string, args: unknown[] = []) => reader.readContract({ address, abi, functionName, args } as never) as Promise<T>;
  log(`   circle ${c.X407Circle}\n   escrow ${c.AssetEscrow}`);

  log("2. Four agents get mUSD, approve the circle and join with a stake of 100 mUSD (limit 80% = 80 mUSD)");
  for (const a of [alice, bob, carol, dave]) {
    await send(a, c.MockUSD, tokenAbi, "faucet", [a.address, 200n * U]);
    await send(a, c.MockUSD, tokenAbi, "approve", [c.X407Circle, 1000n * U]);
    await send(a, c.X407Circle, circleAbi, "join", [100n * U]);
  }
  const genesis = await read<bigint>(c.X407Circle, circleAbi, "genesis");
  const [epochLength, clearingWindow, paymentWindow] = await Promise.all(["epochLength", "clearingWindow", "paymentWindow"].map((f) => read<bigint>(c.X407Circle, circleAbi, f)));
  const epoch = await read<bigint>(c.X407Circle, circleAbi, "currentEpoch");
  const block = async () => (await reader.getBlock()).timestamp;
  const goTo = async (t: bigint) => advance(Number(t - (await block())));
  log(`   epoch ${epoch} is open`);

  log("3. Dave locks an NFT in the escrow for Alice at 10 mUSD (asset class A)");
  await send(dave, c.MockAsset721, nftAbi, "mint", [dave.address, 1n]);
  await send(dave, c.MockAsset721, nftAbi, "approve", [c.AssetEscrow, 1n]);
  await send(dave, c.AssetEscrow, escrowAbi, "lockAsset", [alice.address, c.MockAsset721, 0, 1n, 1n, 10n * U, epoch]);

  log("4. Vouchers (EIP-712, signed by each debtor): a ring alice -> bob 30, bob -> carol 20, carol -> alice 25, and alice -> dave 10 for the NFT");
  const edges = [
    [alice, bob, 30n], [bob, carol, 20n], [carol, alice, 25n], [alice, dave, 10n],
  ] as const;
  for (const [debtor, creditor, amount] of edges) {
    const voucher = { epoch, debtor: debtor.address, creditor: creditor.address, cumulative: amount * U, nonce: BigInt(1) };
    const signature = await signVoucher(c.X407Circle, voucher, debtor);
    await send(creditor, c.X407Circle, circleAbi, "registerVoucher", [voucher, signature]);
    log(`   ${who(debtor.address)} owes ${who(creditor.address)} ${amount} mUSD`);
  }

  const pairs = async () => (await reader.getLogs({ address: c.X407Circle, event: events.voucher, fromBlock: BigInt(0) })).map((l) => ({ epoch: Number(l.args.epoch), debtor: l.args.debtor!, creditor: l.args.creditor! }));
  const relayer = (budgetWei?: bigint) => chainCircle({ circle: c.X407Circle, privateKey: `0x${Buffer.from(deployer.getHdKey().privateKey!).toString("hex")}`, rpcUrl: RPC, pairs, budgetWei, pollMs: 50 });

  log("5. Clearing window: the solver finds the cycle (the same code the live keeper runs)");
  await goTo(genesis + (epoch - BigInt(1)) * epochLength + epochLength + BigInt(1));
  const capped = relayer(BigInt(1)); // a budget of 1 wei: nothing may be sent
  const blocksBefore = await reader.getBlockNumber();
  const skipped = await runOnce(capped);
  check(skipped.length === 1 && skipped[0]!.kind === "error" && /budget/.test((skipped[0] as { message: string }).message) && capped.spentWei() === BigInt(0) && (await reader.getBlockNumber()) === blocksBefore, "a run over its HBAR budget sends nothing (no transaction was mined)");
  const solver = relayer();
  const cleared = await runOnce(solver);
  check(cleared.length === 1 && cleared[0]!.kind === "clear" && (cleared[0] as { amount: string }).amount === String(20n * U), "one cycle of 20 mUSD per edge is cleared");
  check((await runOnce(relayer())).length === 0, "running the solver again does nothing (idempotent)");

  log("6. Payment phase: debtors pay what is left in cash (the contract moves mUSD from debtor to creditor)");
  await goTo(genesis + (epoch - BigInt(1)) * epochLength + epochLength + clearingWindow + BigInt(1));
  for (const [debtor, creditor, left] of [[alice, bob, 10n], [carol, alice, 5n], [alice, dave, 10n]] as const) {
    const before = await read<bigint>(c.MockUSD, tokenAbi, "balanceOf", [creditor.address]);
    await send(debtor, c.X407Circle, circleAbi, "settle", [epoch, creditor.address]);
    const after = await read<bigint>(c.MockUSD, tokenAbi, "balanceOf", [creditor.address]);
    check(after - before === left * U, `${who(debtor.address)} paid ${who(creditor.address)} ${left} mUSD in cash`);
  }

  log("7. The escrow releases the NFT to Alice because the 10 mUSD edge is paid");
  check(await read<boolean>(c.AssetEscrow, escrowAbi, "isPaid", [1n]), "escrow deal 1 is paid");
  await send(dave, c.AssetEscrow, escrowAbi, "completeEscrow", [1n]);
  check(getAddress(await read<Address>(c.MockAsset721, nftAbi, "ownerOf", [1n])) === alice.address, "the NFT now belongs to Alice");

  log("8. Final phase: the keeper finds nothing left to take from stake");
  await goTo(genesis + (epoch - BigInt(1)) * epochLength + epochLength + clearingWindow + paymentWindow + BigInt(1));
  check((await runOnce(relayer())).length === 0, "no debt remains, nothing is slashed");

  const all = async <T,>(event: typeof events.cleared | typeof events.paid | typeof events.voucher, pick: (l: never) => T) => (await reader.getLogs({ address: c.X407Circle, event: event as never, fromBlock: BigInt(0) })).map(pick as never) as T[];
  const sum = (xs: bigint[]) => xs.reduce((a, b) => a + b, BigInt(0));
  const gross = sum(await all(events.voucher, (l: { args: { increase: bigint } }) => l.args.increase));
  const clearedTotal = sum(await all(events.cleared, (l: { args: { amount: bigint; members: Address[] } }) => l.args.amount * BigInt(l.args.members.length)));
  const paid = sum(await all(events.paid, (l: { args: { amount: bigint } }) => l.args.amount));
  const fee = await read<bigint>(c.X407Circle, circleAbi, "reserveFund");
  check(gross === 85n * U && clearedTotal === 60n * U && paid === 25n * U, "gross 85, cleared 60, paid 25 mUSD");

  log("\n================ Summary (local chain, epoch " + epoch + ") ================");
  log(`gross debt   ${mUSD(gross)}   (4 vouchers)`);
  log(`cleared      ${mUSD(clearedTotal)}   (${Number((clearedTotal * BigInt(100)) / gross)}% disappeared with no cash moving)`);
  log(`paid in cash ${mUSD(paid)}   (the rest, by the debtors, in the Payment phase)`);
  log(`reserve fund ${mUSD(fee)}   (clearing fee)`);
  log(`NFT          escrowed by Dave, released to Alice after payment`);
  log(`time         ${Math.round((Date.now() - t0) / 1000)} s`);
}

main().then(() => process.exit(0), (e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
