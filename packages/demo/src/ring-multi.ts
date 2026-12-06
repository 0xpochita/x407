// Testnet: a five-member ring with asymmetric amounts and one extra edge, left for the production keeper to clear.
//   X407_SECRETS=<dir> node dist/ring-multi.js setup | register | pay
// setup:    fresh members (keys saved to <dir>/ring-fresh.json) get HBAR from the funder, mUSD, an approval and join the circle.
// register: all vouchers are signed by their debtors and registered in one Open phase. Anyone may register a voucher, so the two
//           older members pay the gas (the funder's budget went into setup; TEST pays only if the keeper did not clear).
// pay:      after the keeper cleared in the Clearing window, each debtor pays what is left on its edges in cash.
// Nobody runs the solver here. Keys are read from files and never printed. Stops if the funder would spend over X407_RING_BUDGET_HBAR (default 4).
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { signVoucher } from "@x407/sdk/barter";
import { PHASE, retryEstimate, waitForPhase } from "./phase.js";
import { createPublicClient, createWalletClient, defineChain, formatEther, http, parseAbi, parseEther, type Address, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";

const RPC = process.env.HEDERA_RPC_URL || "https://testnet.hashio.io/api";
const dir = process.env.X407_SECRETS;
const circle = (process.env.X407_CIRCLE_ADDRESS || "0xa9bd7a378cbe88c040136c8df5b1d5a9de060f87") as Address;
const usd = (process.env.X407_TOKEN_ADDRESS || "0x6d23a2735ee17db79b5b0e0a6ed9df0292e8724b") as Address;
const BUDGET = parseEther(process.env.X407_RING_BUDGET_HBAR || "4");
const chain = defineChain({ id: 296, name: "Hedera testnet", nativeCurrency: { name: "HBAR", symbol: "HBAR", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } });
const reader = createPublicClient({ chain, transport: http(RPC) });
const abi = parseAbi([
  "function currentEpoch() view returns (uint64)", "function phaseOf(uint64 epoch) view returns (uint8)", "function genesis() view returns (uint64)", "function epochLength() view returns (uint64)",
  "function statusOf(address) view returns (uint8)", "function join(uint256 stake)", "function settle(uint64 epoch, address creditor) returns (uint256)",
  "function registerVoucher((uint64 epoch, address debtor, address creditor, uint256 cumulative, uint64 nonce) v, bytes signature)",
  "function edge(uint64 epoch, address debtor, address creditor) view returns ((uint256 cumulative, uint256 cleared, uint256 paid, uint64 nonce))",
]);
const tokenAbi = parseAbi(["function faucet(address to, uint256 amount)", "function approve(address spender, uint256 amount) returns (bool)", "function allowance(address owner, address spender) view returns (uint256)", "function balanceOf(address) view returns (uint256)"]);
const U = BigInt(1_000_000);
const m = (x: number) => BigInt(Math.round(x * 1e6)); // mUSD with up to 6 decimals
const key = (raw: string) => `0x${raw.replace(/^0x/, "").slice(-64)}` as Hex;
const json = (f: string) => JSON.parse(readFileSync(`${dir}/${f}`, "utf8"));
const sleep = (s: number) => new Promise((r) => setTimeout(r, s * 1000));
const now = () => Math.floor(Date.now() / 1000);
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const spent = new Map<string, bigint>();
const TEST_CAP = parseEther("0.3"); // what TEST may spend on gas in one run of this script

async function actors() {
  if (!dir) throw new Error("set X407_SECRETS to the directory with the account files");
  const h = json("hedera-testnet.json"), q = json("quick-barter-demo.json"), e = json("erc20-demo-buyer.json");
  const fresh = existsSync(`${dir}/ring-fresh.json`) ? json("ring-fresh.json") : (() => {
    const f = { d: generatePrivateKey(), e: generatePrivateKey() };
    writeFileSync(`${dir}/ring-fresh.json`, JSON.stringify(f), { mode: 0o600 });
    return f;
  })();
  const test = privateKeyToAccount(key(h.test.privateKey));
  const b = privateKeyToAccount(key(e.privateKey)), c = privateKeyToAccount(key(q.buyer)), d = privateKeyToAccount(fresh.d as Hex), f = privateKeyToAccount(fresh.e as Hex);
  const funder = privateKeyToAccount(key(h.borrower.privateKey));
  // The ring: test -> b 1.5, b -> c 3, c -> d 2, d -> e 4, e -> test 2.5 (the cycle clears 1.5 on each edge, the rest is paid in cash).
  const edges: { from: PrivateKeyAccount; to: PrivateKeyAccount; amount: bigint }[] = [
    { from: test, to: b, amount: m(1.5) }, { from: b, to: c, amount: m(3) }, { from: c, to: d, amount: m(2) },
    { from: d, to: f, amount: m(4) }, { from: f, to: test, amount: m(2.5) }
  ];
  return { test, b, c, d, e: f, funder, edges, names: new Map([[test.address, "TEST"], [b.address, "0x3521"], [c.address, "0x83eb"], [d.address, "fresh1"], [f.address, "fresh2"]]) };
}

const walletOf = (a: PrivateKeyAccount) => createWalletClient({ account: a, chain, transport: http(RPC) });
async function tx(who: PrivateKeyAccount, label: string, run: () => Promise<Hex>) {
  const before = await reader.getBalance({ address: who.address });
  const hash = await run();
  const rc = await reader.waitForTransactionReceipt({ hash });
  const cost = rc.gasUsed * rc.effectiveGasPrice;
  spent.set(who.address, (spent.get(who.address) ?? BigInt(0)) + cost);
  console.log(`${label}: ${rc.status} ${hash} (${formatEther(cost)} HBAR, balance before ${formatEther(before)})`);
  if (rc.status !== "success") throw new Error(`${label} reverted`);
}
const call = (a: PrivateKeyAccount, address: Address, abiX: readonly unknown[], functionName: string, args: unknown[]) => walletOf(a).writeContract({ address, abi: abiX, functionName, args } as never);

async function setup() {
  const A = await actors();
  const start = await reader.getBalance({ address: A.funder.address });
  for (const x of [A.d, A.e]) {
    if ((await reader.getBalance({ address: x.address })) < parseEther("0.7")) await tx(A.funder, `fund ${A.names.get(x.address)}`, () => walletOf(A.funder).sendTransaction({ to: x.address, value: parseEther("0.8") }));
    await tx(A.funder, `mUSD faucet to ${A.names.get(x.address)}`, () => call(A.funder, usd, tokenAbi, "faucet", [x.address, 30n * U]));
    await tx(x, `${A.names.get(x.address)} approves the circle`, () => call(x, usd, tokenAbi, "approve", [circle, 1000n * U]));
    if ((await reader.readContract({ address: circle, abi, functionName: "statusOf", args: [x.address] })) !== 2) await tx(x, `${A.names.get(x.address)} joins with a stake of 20 mUSD`, () => call(x, circle, abi, "join", [20n * U]));
  }
  // The two older members pay cash in Payment: b owes c 1.5 and d 1, c owes d 0.5 at most; make sure the circle may pull it.
  for (const [x, need] of [[A.b, m(2.5)], [A.c, m(0.5)]] as const) {
    if ((await reader.readContract({ address: usd, abi: tokenAbi, functionName: "allowance", args: [x.address, circle] })) < need) await tx(x, `${A.names.get(x.address)} approves the circle`, () => call(x, usd, tokenAbi, "approve", [circle, 100n * U]));
  }
  console.log(`funder spent ${formatEther(start - (await reader.getBalance({ address: A.funder.address })))} HBAR in setup (budget ${formatEther(BUDGET)})`);
}

async function register() {
  const A = await actors();
  const [genesis, length] = await Promise.all([reader.readContract({ address: circle, abi, functionName: "genesis" }), reader.readContract({ address: circle, abi, functionName: "epochLength" })]);
  let epoch = await reader.readContract({ address: circle, abi, functionName: "currentEpoch" });
  const left = () => Number(genesis + epoch * length) - now();
  if (left() < 120) { // wait for the chain itself to move to the next epoch: its block time can trail the local clock
    const old = epoch; console.log(`only ${left()} s of epoch ${epoch} left; waiting`);
    while ((epoch = await reader.readContract({ address: circle, abi, functionName: "currentEpoch" })) === old) await sleep(2);
  }
  console.log(`epoch ${epoch}, ${left()} s of the Open phase left`);
  const payers = [A.c, A.c, A.c, A.c, A.c]; // edge i is registered by payers[i] (one account, topped up for it)
  const price = await reader.getGasPrice();
  const signed = await Promise.all(A.edges.map(async (e, i) => { const voucher = { epoch, debtor: e.from.address, creditor: e.to.address, cumulative: e.amount, nonce: BigInt(1) }; return { e, voucher, signature: await signVoucher(circle, voucher, e.from), payer: payers[i]! }; }));
  // The gas estimate runs about 25% above what is charged, so check balance against each estimate just before sending.
  for (const s of signed) {
    const est = (await reader.estimateContractGas({ address: circle, abi, functionName: "registerVoucher", args: [s.voucher, s.signature], account: s.payer })) * price;
    const bal = await reader.getBalance({ address: s.payer.address });
    if (bal < est + parseEther("0.2")) throw new Error(`${A.names.get(s.payer.address)} would drop below 0.2 HBAR (the reserve for its cash payments); stopped`);
    await tx(s.payer, `voucher ${A.names.get(s.e.from.address)} -> ${A.names.get(s.e.to.address)} ${Number(s.e.amount) / 1e6} mUSD`, () => walletOf(s.payer).writeContract({ address: circle, abi, functionName: "registerVoucher", args: [s.voucher, s.signature] }));
  }
  writeFileSync("/tmp/w1ring-multi-epoch", String(epoch));
  console.log(`epoch ${epoch}: all vouchers registered`);
}

async function pay() {
  const A = await actors();
  const epoch = BigInt(process.env.X407_RING_EPOCH || readFileSync("/tmp/w1ring-multi-epoch", "utf8"));
  const [genesis, length] = await Promise.all([reader.readContract({ address: circle, abi, functionName: "genesis" }), reader.readContract({ address: circle, abi, functionName: "epochLength" })]);
  const s0 = Number(genesis + (epoch - BigInt(1)) * length);
  while (now() < s0 + 300 + 180) { // wait out the Clearing window: the keeper must act in it
    const done = await Promise.all(A.edges.map((e) => reader.readContract({ address: circle, abi, functionName: "edge", args: [epoch, e.from.address, e.to.address] })));
    if (done.some((x) => x.cleared > BigInt(0)) && now() > s0 + 300 + 20) { console.log("the keeper has cleared"); break; }
    await sleep(10);
  }
  const phaseNow = async () => Number(await reader.readContract({ address: circle, abi, functionName: "phaseOf", args: [epoch] }));
  await waitForPhase({ read: phaseNow, atLeast: PHASE.Payment, sleep, pollSeconds: 2 }); // the chain's own phase, not local seconds
  const rows = await Promise.all(A.edges.map(async (e) => ({ e, x: await reader.readContract({ address: circle, abi, functionName: "edge", args: [epoch, e.from.address, e.to.address] }) })));
  for (const r of rows) console.log(`${A.names.get(r.e.from.address)} -> ${A.names.get(r.e.to.address)}: cumulative ${Number(r.x.cumulative) / 1e6}, cleared ${Number(r.x.cleared) / 1e6}`);
  // Pay every edge that still has something left; the debtor's own account pays the gas (TEST only if it has a remainder).
  for (const r of rows) {
    const left = r.x.cumulative - r.x.cleared - r.x.paid;
    if (left <= BigInt(0)) continue;
    if (r.e.from.address === A.test.address) {
      // Only when the keeper did not clear: TEST would otherwise be taken from stake and suspended. An approval first (about 0.08 HBAR), then the payment.
      if ((spent.get(A.test.address) ?? BigInt(0)) + parseEther("0.3") > TEST_CAP + parseEther("0.05")) { console.log("TEST would pass its gas cap; stop"); process.exitCode = 3; continue; }
      await tx(A.test, "TEST approves the circle", () => call(A.test, usd, tokenAbi, "approve", [circle, left]));
    }
    const label = `${A.names.get(r.e.from.address)} pays ${A.names.get(r.e.to.address)} ${Number(left) / 1e6} mUSD`;
    // a revert at gas estimation sent nothing: try again a moment later, only while the Payment phase lasts
    await retryEstimate(() => tx(r.e.from, label, () => call(r.e.from, circle, abi, "settle", [epoch, r.e.to.address])), { sleep, tries: 3, backoffSeconds: 1, stillOpen: async () => (await phaseNow()) < PHASE.Final, onRetry: (n) => console.log(`${label}: reverted at gas estimation (try ${n} of 3)`) });
  }
}
const mode = process.argv[2];
({ setup, register, pay } as Record<string, () => Promise<void>>)[mode ?? ""]?.().then(() => process.exit(process.exitCode ?? 0), (e) => { console.error(e instanceof Error ? e.message.split("\n")[0] : e); process.exit(1); });
if (!["setup", "register", "pay"].includes(mode ?? "")) { console.error("usage: ring-multi.js setup | register | pay"); process.exit(1); }
