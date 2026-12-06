// Live demo of the parity add-ons on Hedera testnet: X407Deals (bond, dispute, ruling, release) and OwnershipEscrow
// (a MockOwnable project sold for circle credit). Usage (from apps/web, Bun): bun scripts/parity-demo.ts
// Keys are read from <workspace>/.secrets and never printed. The arbiter is the borrower account, temporarily.
import { readFileSync } from "node:fs";
import { createPublicClient, createWalletClient, defineChain, getAddress, http, keccak256, parseAbi, toBytes, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const SEC = process.env.X407_SECRETS ?? "../../../../.secrets";
const DEPLOY = JSON.parse(readFileSync("../../packages/contracts/deployments/hedera-testnet.json", "utf8"));
const c = DEPLOY.contracts as Record<string, { address: string }>;
const a = (n: string) => getAddress(c[n]!.address);
const CIRCLE = a("X407Circle"), USD = a("MockUSD");
const DEALS = getAddress(DEPLOY.parityAddons.contracts.X407Deals.address);
const OWN = getAddress(DEPLOY.parityAddons.contracts.OwnershipEscrow.address);
const PROJECT = getAddress(DEPLOY.parityAddons.contracts.MockOwnable.address);
const chain = defineChain({ id: 296, name: "Hedera testnet", nativeCurrency: { name: "HBAR", symbol: "HBAR", decimals: 18 }, rpcUrls: { default: { http: ["https://testnet.hashio.io/api"] } } });
const pub = createPublicClient({ chain, transport: http() });
const U = 1_000_000n;
const sleep = (s: number) => new Promise((r) => setTimeout(r, s * 1000));
const asKey = (k: string) => (k.startsWith("0x") ? k : `0x${k}`) as Hex;
const hedera = JSON.parse(readFileSync(`${SEC}/hedera-testnet.json`, "utf8"));
const test = privateKeyToAccount(asKey(hedera.test.privateKey)); // seller of both demos
const arbiter = privateKeyToAccount(asKey(hedera.borrower.privateKey)); // temporary arbiter
const buyer = privateKeyToAccount(JSON.parse(readFileSync(`${SEC}/quick-barter-demo.json`, "utf8")).buyer); // member since the quick barter

const abi = parseAbi([
  "function faucet(address to, uint256 amount)", "function approve(address spender, uint256 amount) returns (bool)", "function balanceOf(address) view returns (uint256)",
  "function open(address buyer, bytes32 termsHash, uint256 bond, uint64 deliverBy, uint64 window) returns (uint256)",
  "function markDelivered(uint256 dealId)", "function dispute(uint256 dealId)", "function rule(uint256 dealId, uint256 toBuyer)", "function release(uint256 dealId)", "function dealCount() view returns (uint256)",
  "function announce(address target, address buyer, uint256 price, uint64 epoch, uint64 expiresAt) returns (uint256)", "function lock(uint256 dealId)", "function complete(uint256 dealId)", "function isPaid(uint256 dealId) view returns (bool)",
  "function transferOwnership(address newOwner)", "function owner() view returns (address)", "function bump()", "function counter() view returns (uint256)",
  "function currentEpoch() view returns (uint64)", "function epochStart(uint64) view returns (uint64)", "function settle(uint64 epoch, address creditor) returns (uint256)",
  "function registerVoucher((uint64 epoch, address debtor, address creditor, uint256 cumulative, uint64 nonce) v, bytes signature)",
]);

async function tx(label: string, account: ReturnType<typeof privateKeyToAccount>, address: Address, functionName: string, args: readonly unknown[] = []) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const base: any = { address, abi, functionName, args, account };
  const gas = await pub.estimateContractGas(base).catch(() => null);
  const hash = await createWalletClient({ account, chain, transport: http() }).writeContract({ ...base, chain, gas: gas ? (gas * 13n) / 10n : 160_000n });
  const r = await pub.waitForTransactionReceipt({ hash });
  console.log(`${label} | est.gas ${gas ?? "n/a"} | ${r.status === "success" ? "success" : "FAILED"} ${hash} gasUsed ${r.gasUsed}`);
  if (r.status !== "success") throw new Error(`${label} failed`);
  return hash;
}
const read = <T,>(address: Address, functionName: string, args: readonly unknown[] = []) =>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  pub.readContract({ address, abi, functionName, args } as any) as Promise<T>;
const bal = (who: Address) => read<bigint>(USD, "balanceOf", [who]);
const fmt = (v: bigint) => `${Number(v) / 1e6} mUSD`;
const now = () => Math.floor(Date.now() / 1000);

console.log(`seller/TEST ${test.address}\nbuyer ${buyer.address}\narbiter (temporary) ${arbiter.address}`);
await tx("TEST mUSD faucet for the bonds", test, USD, "faucet", [test.address, 30n * U]);
await tx("TEST approves X407Deals", test, USD, "approve", [DEALS, 100n * U]);

// ---- (a) bond, delivery, dispute, ruling: the buyer is refunded from the bond
const terms = (name: string) => keccak256(toBytes(`x407 demo deal: ${name}`));
await tx("open deal: bond 10 mUSD", test, DEALS, "open", [buyer.address, terms("refund"), 10n * U, BigInt(now() + 3600), 300n]);
const d1 = await read<bigint>(DEALS, "dealCount");
await tx("seller marks delivered", test, DEALS, "markDelivered", [d1]);
await tx("buyer disputes inside the window", buyer, DEALS, "dispute", [d1]);
const before = await bal(buyer.address);
await tx("arbiter rules: the whole bond to the buyer", arbiter, DEALS, "rule", [d1, 10n * U]);
console.log(`buyer received ${fmt((await bal(buyer.address)) - before)} from the bond; Deals holds ${fmt(await bal(DEALS))}`);

// ---- release path: no dispute, the bond goes back to the seller after the window
await tx("open deal 2: bond 5 mUSD", test, DEALS, "open", [buyer.address, terms("release"), 5n * U, BigInt(now() + 3600), 300n]);
const d2 = await read<bigint>(DEALS, "dealCount");
await tx("seller marks delivered (deal 2)", test, DEALS, "markDelivered", [d2]);
const releaseAt = now() + 300 + 3;

// ---- (b) ownership escrow, aligned to a fresh Open epoch
const EL = 300;
let epoch = Number(await read<bigint>(CIRCLE, "currentEpoch"));
let start = Number(await read<bigint>(CIRCLE, "epochStart", [BigInt(epoch)]));
if (start + EL - now() < 150) {
  const w = start + EL - now() + 3;
  console.log(`waiting ${w}s for the next epoch`);
  await sleep(w);
  epoch += 1;
  start = Number(await read<bigint>(CIRCLE, "epochStart", [BigInt(epoch)]));
}
console.log("epoch", epoch);
const expiresAt = start + EL + 180 + 180 + 3600; // an hour after the Final phase begins
await tx("seller announces the sale of the project for 10 mUSD", test, OWN, "announce", [PROJECT, buyer.address, 10n * U, BigInt(epoch), BigInt(expiresAt)]);
const o1 = await read<bigint>(OWN, "dealCount");
await tx("seller hands the ownership to the escrow", test, PROJECT, "transferOwnership", [OWN]);
await tx("seller locks the deal", test, OWN, "lock", [o1]);
const voucher = { epoch: BigInt(epoch), debtor: buyer.address, creditor: test.address, cumulative: 10n * U, nonce: 1n };
const signature = await buyer.signTypedData({
  domain: { name: "X407", version: "1", chainId: 296, verifyingContract: CIRCLE },
  types: { Voucher: [{ name: "epoch", type: "uint64" }, { name: "debtor", type: "address" }, { name: "creditor", type: "address" }, { name: "cumulative", type: "uint256" }, { name: "nonce", type: "uint64" }] },
  primaryType: "Voucher", message: voucher,
});
await tx("buyer's voucher for 10 mUSD registered", test, CIRCLE, "registerVoucher", [voucher, signature]);

// the release of deal 2 falls in the waiting time
if (releaseAt > now()) { console.log(`waiting ${releaseAt - now()}s for the window of deal 2`); await sleep(releaseAt - now()); }
const sellerBefore = await bal(test.address);
await tx("anyone releases the bond of deal 2 to the seller", buyer, DEALS, "release", [d2]);
console.log(`seller got ${fmt((await bal(test.address)) - sellerBefore)} back`);

const payAt = start + EL + 180 + 3;
if (payAt > now()) { console.log(`waiting ${payAt - now()}s for the Payment phase`); await sleep(payAt - now()); }
await tx("buyer settles 10 mUSD in cash", buyer, CIRCLE, "settle", [BigInt(epoch), test.address]);
console.log("isPaid:", await read<boolean>(OWN, "isPaid", [o1]));
await tx("complete: ownership goes to the buyer", buyer, OWN, "complete", [o1]);
console.log("project owner is the buyer:", (await read<Address>(PROJECT, "owner")).toLowerCase() === buyer.address.toLowerCase());
await tx("buyer uses its new control (bump)", buyer, PROJECT, "bump");
console.log("counter:", String(await read<bigint>(PROJECT, "counter")), "; TEST HBAR left:", String(Number(await pub.getBalance({ address: test.address })) / 1e18));
console.log("done");
