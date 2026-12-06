// Testnet: a four-member ring of 1 mUSD each, registered in one epoch and cleared by the keeper (the production cron, or any solver).
//   X407_SECRETS=<dir with hedera-testnet.json, quick-barter-demo.json, erc20-demo-buyer.json> node dist/live-ring.js
// Keys are read from those files and never printed. TEST only signs; the finder account pays gas for the four registrations.
// Stops before sending if the estimated gas of the four transactions is above X407_RING_BUDGET_HBAR (default 1.5).
import { readFileSync } from "node:fs";
import { signVoucher } from "@x407/sdk/barter";
import { createPublicClient, createWalletClient, defineChain, formatEther, getAddress, http, parseAbi, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const RPC = process.env.HEDERA_RPC_URL || "https://testnet.hashio.io/api";
const dir = process.env.X407_SECRETS;
const circle = (process.env.X407_CIRCLE_ADDRESS || "0xa9bd7a378cbe88c040136c8df5b1d5a9de060f87") as Address;
const BUDGET = BigInt(Math.round(Number(process.env.X407_RING_BUDGET_HBAR || "1.5") * 1e6)) * BigInt(1e12);
const chain = defineChain({ id: 296, name: "Hedera testnet", nativeCurrency: { name: "HBAR", symbol: "HBAR", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } });
const reader = createPublicClient({ chain, transport: http(RPC) });
const abi = parseAbi([
  "function currentEpoch() view returns (uint64)", "function phaseOf(uint64 epoch) view returns (uint8)", "function genesis() view returns (uint64)", "function epochLength() view returns (uint64)",
  "function registerVoucher((uint64 epoch, address debtor, address creditor, uint256 cumulative, uint64 nonce) v, bytes signature)",
  "function edge(uint64 epoch, address debtor, address creditor) view returns ((uint256 cumulative, uint256 cleared, uint256 paid, uint64 nonce))",
  "function statusOf(address) view returns (uint8)",
]);
const key = (raw: string) => `0x${raw.replace(/^0x/, "").slice(-64)}` as Hex;
const json = (f: string) => JSON.parse(readFileSync(`${dir}/${f}`, "utf8"));
const sleep = (s: number) => new Promise((r) => setTimeout(r, s * 1000));
const now = () => Math.floor(Date.now() / 1000);

async function main() {
  if (!dir) throw new Error("set X407_SECRETS to the directory with the account files");
  const h = json("hedera-testnet.json"), q = json("quick-barter-demo.json"), e = json("erc20-demo-buyer.json");
  const test = privateKeyToAccount(key(h.test.privateKey));
  const finder = privateKeyToAccount(key(q.finder));
  const third = privateKeyToAccount(key(e.privateKey));
  const fourth = privateKeyToAccount(key(q.buyer));
  const ring = [test, finder, third, fourth]; // test -> finder -> third -> fourth -> test
  const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
  for (const a of ring) if ((await reader.readContract({ address: circle, abi, functionName: "statusOf", args: [a.address] })) !== 2) throw new Error(`${short(a.address)} is not an Active member`);

  const [genesis, length] = await Promise.all([reader.readContract({ address: circle, abi, functionName: "genesis" }), reader.readContract({ address: circle, abi, functionName: "epochLength" })]);
  let epoch = await reader.readContract({ address: circle, abi, functionName: "currentEpoch" });
  const left = () => Number(genesis + epoch * length) - now();
  if (left() < 100) { // not enough of the Open phase left for four transactions
    console.log(`only ${left()} s of epoch ${epoch} left; waiting for the next one`);
    await sleep(left() + 6);
    epoch = await reader.readContract({ address: circle, abi, functionName: "currentEpoch" });
  }
  console.log(`epoch ${epoch}, ${left()} s of the Open phase left; ring ${ring.map((a) => short(a.address)).join(" -> ")} -> ${short(test.address)}`);

  const amount = BigInt(1_000_000);
  const vouchers = await Promise.all(ring.map(async (d, i) => {
    const voucher = { epoch, debtor: d.address, creditor: ring[(i + 1) % ring.length]!.address, cumulative: amount, nonce: BigInt(1) };
    return { voucher, signature: await signVoucher(circle, voucher, d) };
  }));
  const wallet = createWalletClient({ account: finder, chain, transport: http(RPC) });
  const price = await reader.getGasPrice();
  let estimate = BigInt(0);
  for (const v of vouchers) estimate += (await reader.estimateContractGas({ address: circle, abi, functionName: "registerVoucher", args: [v.voucher, v.signature], account: finder })) * price;
  console.log(`estimated gas of the four registrations: ${formatEther(estimate)} HBAR (budget ${formatEther(BUDGET)})`);
  if (estimate > BUDGET) throw new Error("over budget, nothing sent");
  const before = await reader.getBalance({ address: finder.address });
  for (const v of vouchers) {
    const hash = await wallet.writeContract({ address: circle, abi, functionName: "registerVoucher", args: [v.voucher, v.signature] });
    const rc = await reader.waitForTransactionReceipt({ hash });
    console.log(`voucher ${short(v.voucher.debtor)} -> ${short(v.voucher.creditor)} 1 mUSD: ${rc.status} ${hash}`);
    if (rc.status !== "success") throw new Error("registration reverted");
  }
  console.log(`gas paid by the finder account: ${formatEther(before - (await reader.getBalance({ address: finder.address })))} HBAR (TEST paid nothing)`);

  // Wait for the keeper: the Clearing window ends 480 s after the epoch starts; Final comes 180 s later.
  const edges = () => Promise.all(ring.map((d, i) => reader.readContract({ address: circle, abi, functionName: "edge", args: [epoch, d.address, ring[(i + 1) % ring.length]!.address] })));
  const deadline = Number(genesis + (epoch - BigInt(1)) * length) + 480 + 60;
  for (;;) {
    const es = await edges();
    if (es.every((x) => x.cleared === amount)) { console.log("cleared: all four edges are cleared, nothing left to pay"); return; }
    if (now() > deadline) { console.log(`not cleared by the keeper within the Clearing window: ${es.map((x) => x.cleared).join(",")}`); process.exitCode = 2; return; }
    await sleep(15);
  }
}
main().then(() => process.exit(process.exitCode ?? 0), (e) => { console.error(e instanceof Error ? e.message.split("\n")[0] : e); process.exit(1); });
