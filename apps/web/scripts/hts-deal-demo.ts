// Live escrow deal with a real HTS fungible token on Hedera testnet: allow the token, lock it in AssetEscrow (kind ERC20, through the
// token's ERC-20 facade), the buyer signs a voucher for the price, pays in cash in the Payment phase, completeEscrow hands the tokens over.
// Usage (from apps/web, Bun): HTS_TOKEN=0x…facade bun scripts/hts-deal-demo.ts   (create the token first: node scripts/hedera/create-hts-token.mjs)
// Keys are read from <workspace>/.secrets and never printed. Everything is testnet.
import { readFileSync } from "node:fs";
import { createPublicClient, createWalletClient, defineChain, getAddress, http, parseAbi, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const SEC = process.env.X407_SECRETS ?? "../../../../.secrets";
const DEPLOY = JSON.parse(readFileSync("../../packages/contracts/deployments/hedera-testnet.json", "utf8")).contracts as Record<string, { address: string }>;
const addr = (n: string) => getAddress(DEPLOY[n]!.address);
const CIRCLE = addr("X407Circle"), USD = addr("MockUSD"), ESCROW = addr("AssetEscrow");
const TOKEN = getAddress(process.env.HTS_TOKEN ?? "0x0000000000000000000000000000000000b36dbd"); // facade of 0.0.11759037
const chain = defineChain({ id: 296, name: "Hedera testnet", nativeCurrency: { name: "HBAR", symbol: "HBAR", decimals: 18 }, rpcUrls: { default: { http: ["https://testnet.hashio.io/api"] } } });
const pub = createPublicClient({ chain, transport: http() });
const U = 1_000_000n;
const AMOUNT = 300n * U; // 300 tokens, 6 decimals
const PRICE = 5n * U;
const sleep = (s: number) => new Promise((r) => setTimeout(r, s * 1000));
const asKey = (k: string) => (k.startsWith("0x") ? k : `0x${k}`) as Hex;
const hedera = JSON.parse(readFileSync(`${SEC}/hedera-testnet.json`, "utf8"));
const seller = privateKeyToAccount(asKey(hedera.test.privateKey)); // TEST: treasury of the token
const owner = privateKeyToAccount(asKey(hedera.borrower.privateKey)); // owner of AssetEscrow (allow list)
const buyer = privateKeyToAccount(JSON.parse(readFileSync(`${SEC}/quick-barter-demo.json`, "utf8")).buyer);

const abi = parseAbi([
  "function approve(address spender, uint256 amount) returns (bool)", "function balanceOf(address) view returns (uint256)", "function allowance(address,address) view returns (uint256)",
  "function currentEpoch() view returns (uint64)", "function epochStart(uint64) view returns (uint64)", "function phaseOf(uint64) view returns (uint8)",
  "function settle(uint64 epoch, address creditor) returns (uint256)",
  "function registerVoucher((uint64 epoch, address debtor, address creditor, uint256 cumulative, uint64 nonce) v, bytes signature)",
  "function setAssetAllowed(address asset, bool allowed)", "function assetAllowed(address) view returns (bool)", "function associate(address token)",
  "function lockAsset(address buyer, address asset, uint8 kind, uint256 tokenId, uint256 amount, uint256 price, uint64 epoch) returns (uint256)",
  "function completeEscrow(uint256 dealId)", "function isPaid(uint256 dealId) view returns (bool)", "function dealCount() view returns (uint256)",
  "function deals(uint256) view returns ((address seller, address buyer, address asset, uint8 kind, uint256 tokenId, uint256 amount, uint256 price, uint64 epoch, uint256 threshold, uint8 status))",
]);
type Acct = ReturnType<typeof privateKeyToAccount>;
async function tx(label: string, account: Acct, address: Address, functionName: string, args: readonly unknown[] = [], fallbackGas = 400_000n) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const base: any = { address, abi, functionName, args, account };
  const gas = await pub.estimateContractGas(base).catch(() => null);
  const hash = await createWalletClient({ account, chain, transport: http() }).writeContract({ ...base, chain, gas: gas ? (gas * 13n) / 10n : fallbackGas });
  const r = await pub.waitForTransactionReceipt({ hash });
  console.log(`${label} | est.gas ${gas ?? "n/a"} | ${r.status === "success" ? "success" : "FAILED"} ${hash} gasUsed ${r.gasUsed}`);
  if (r.status !== "success") throw new Error(`${label} failed`);
  return hash;
}
const read = <T,>(address: Address, functionName: string, args: readonly unknown[] = []) =>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  pub.readContract({ address, abi, functionName, args } as any) as Promise<T>;
const now = () => Math.floor(Date.now() / 1000);
async function sendHbar(label: string, to: Address, value: bigint) {
  const gas = await pub.estimateGas({ account: seller, to, value });
  const hash = await createWalletClient({ account: seller, chain, transport: http() }).sendTransaction({ to, value, chain, gas: (gas * 13n) / 10n });
  const r = await pub.waitForTransactionReceipt({ hash });
  console.log(`${label} | est.gas ${gas} | ${r.status} ${hash}`);
}

console.log(`token facade ${TOKEN}\nseller/TEST ${seller.address}\nbuyer ${buyer.address}\nescrow owner ${owner.address}`);
console.log("seller token balance:", String(await read<bigint>(TOKEN, "balanceOf", [seller.address])));
if (!(await read<boolean>(ESCROW, "assetAllowed", [TOKEN]))) await tx("escrow owner allows the HTS token", owner, ESCROW, "setAssetAllowed", [TOKEN, true]);
if ((await pub.getBalance({ address: buyer.address })) < 1_500_000_000_000_000_000n) await sendHbar("TEST tops up the buyer with 2 HBAR for gas", buyer.address, 2_000_000_000_000_000_000n);
await tx("seller approves the escrow through the token's ERC-20 facade", seller, TOKEN, "approve", [ESCROW, AMOUNT]);

// association: first without any explicit associate (the escrow account has unlimited automatic associations); fall back to associate()
let method = "automatic association (max_automatic_token_associations = -1), no associate call";
const lockArgs = (epoch: number) => [buyer.address, TOKEN, 2, 0n, AMOUNT, PRICE, BigInt(epoch)] as const;
let epoch = Number(await read<bigint>(CIRCLE, "currentEpoch"));
let start = Number(await read<bigint>(CIRCLE, "epochStart", [BigInt(epoch)]));
if (start + 300 - now() < 170) {
  const w = start + 300 - now() + 3; console.log(`waiting ${w}s for the next epoch`); await sleep(w);
  epoch += 1; start = Number(await read<bigint>(CIRCLE, "epochStart", [BigInt(epoch)]));
}
console.log("epoch", epoch);
const probe = await pub.estimateContractGas({ address: ESCROW, abi, functionName: "lockAsset", args: lockArgs(epoch), account: seller }).catch((e: Error) => e);
if (probe instanceof Error) {
  console.log("lock estimate failed without association:", probe.message.split("\n")[0]);
  await tx("associate the escrow with the token (HTS precompile through escrow.associate)", seller, ESCROW, "associate", [TOKEN], 1_200_000n);
  method = "explicit escrow.associate(token) before the lock";
}
await tx("seller locks 300 HTS tokens for the buyer at 5 mUSD (kind ERC20)", seller, ESCROW, "lockAsset", lockArgs(epoch));
const dealId = await read<bigint>(ESCROW, "dealCount");
const deal = await read<{ threshold: bigint }>(ESCROW, "deals", [dealId]);
console.log("deal", String(dealId), "threshold", String(deal.threshold), "| escrow holds", String(await read<bigint>(TOKEN, "balanceOf", [ESCROW])), "tokens | association method:", method);

const voucher = { epoch: BigInt(epoch), debtor: buyer.address, creditor: seller.address, cumulative: deal.threshold, nonce: 1n };
const signature = await buyer.signTypedData({
  domain: { name: "X407", version: "1", chainId: 296, verifyingContract: CIRCLE },
  types: { Voucher: [{ name: "epoch", type: "uint64" }, { name: "debtor", type: "address" }, { name: "creditor", type: "address" }, { name: "cumulative", type: "uint256" }, { name: "nonce", type: "uint64" }] },
  primaryType: "Voucher", message: voucher,
});
await tx("seller registers the buyer's voucher for 5 mUSD", seller, CIRCLE, "registerVoucher", [voucher, signature], 250_000n);
const early = await pub.simulateContract({ address: ESCROW, abi, functionName: "completeEscrow", args: [dealId], account: seller }).then(() => "allowed (unexpected)", () => "refused (not paid yet)");
console.log("completeEscrow before payment:", early);

const payAt = start + 300 + 180 + 3;
if (payAt > now()) { console.log(`waiting ${payAt - now()}s for the Payment phase`); await sleep(payAt - now()); }
await tx("buyer settles 5 mUSD in cash", buyer, CIRCLE, "settle", [BigInt(epoch), seller.address], 160_000n);
console.log("isPaid:", await read<boolean>(ESCROW, "isPaid", [dealId]));
await tx("completeEscrow: the tokens go to the buyer", seller, ESCROW, "completeEscrow", [dealId]);
console.log("buyer token balance:", String(await read<bigint>(TOKEN, "balanceOf", [buyer.address])), "| escrow:", String(await read<bigint>(TOKEN, "balanceOf", [ESCROW])), "| deal status:", String((await read<{ status: number }>(ESCROW, "deals", [dealId])).status));
console.log("TEST HBAR left:", String(Number(await pub.getBalance({ address: seller.address })) / 1e18), "| association method:", method);
console.log("done");
