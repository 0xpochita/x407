// Live demo of X407CircleV2 on Hedera testnet (a separate circle with short epochs, not a replacement for the main circle):
// two members join (TEST and a fresh account F), F opts in to auto-settle and rotates a voucher delegate key, F's delegate signs a
// voucher, F does not pay, and settleFromStake covers the creditor from F's free stake while F stays Active. The old delegate is refused.
// Usage (from apps/web, Bun): CIRCLE_V2=0x… bun scripts/circle-v2-demo.ts   (deploy first: MODE=circle forge script script/DeployParity.s.sol)
// Keys are read from <workspace>/.secrets and never printed. Everything is testnet.
import { existsSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import { createPublicClient, createWalletClient, defineChain, getAddress, http, parseAbi, type Address, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const SEC = process.env.X407_SECRETS ?? "../../../../.secrets";
const DEPLOY = JSON.parse(readFileSync("../../packages/contracts/deployments/hedera-testnet.json", "utf8")).contracts as Record<string, { address: string }>;
const USD = getAddress(DEPLOY.MockUSD!.address);
const CIRCLE = getAddress(process.env.CIRCLE_V2 ?? "");
const EPOCH = Number(process.env.EPOCH_LENGTH ?? 120), CLEARING = Number(process.env.CLEARING_WINDOW ?? 60), PAYMENT = Number(process.env.PAYMENT_WINDOW ?? 60);
const chain = defineChain({ id: 296, name: "Hedera testnet", nativeCurrency: { name: "HBAR", symbol: "HBAR", decimals: 18 }, rpcUrls: { default: { http: ["https://testnet.hashio.io/api"] } } });
const pub = createPublicClient({ chain, transport: http() });
const U = 1_000_000n;
const sleep = (s: number) => new Promise((r) => setTimeout(r, Math.max(0, s) * 1000));
const now = () => Math.floor(Date.now() / 1000);
const asKey = (k: string) => (k.startsWith("0x") ? k : `0x${k}`) as Hex;
const hedera = JSON.parse(readFileSync(`${SEC}/hedera-testnet.json`, "utf8"));
const test = privateKeyToAccount(asKey(hedera.test.privateKey)); // creditor, funder
const FILE = `${SEC}/circle-v2-demo.json`;
if (!existsSync(FILE)) { writeFileSync(FILE, JSON.stringify({ debtor: generatePrivateKey(), delegate1: generatePrivateKey(), delegate2: generatePrivateKey() })); chmodSync(FILE, 0o600); }
const keys = JSON.parse(readFileSync(FILE, "utf8"));
const debtor = privateKeyToAccount(keys.debtor), d1 = privateKeyToAccount(keys.delegate1), d2 = privateKeyToAccount(keys.delegate2);

const abi = parseAbi([
  "function faucet(address to, uint256 amount)", "function approve(address spender, uint256 amount) returns (bool)", "function balanceOf(address) view returns (uint256)",
  "function join(uint256 stakeAmount)", "function statusOf(address) view returns (uint8)", "function stakeOf(address) view returns (uint256)", "function exposure(address) view returns (uint256)",
  "function currentEpoch() view returns (uint64)", "function epochStart(uint64) view returns (uint64)", "function phaseOf(uint64) view returns (uint8)",
  "function setAutoSettle(bool enabled)", "function autoSettleCounts(address member, uint64 epoch) view returns (bool)",
  "function setVoucherSigner(address signer)", "function pendingVoucherSigner(address) view returns (address signer, uint64 fromEpoch)", "function voucherSignerOf(address) view returns (address)",
  "function registerVoucher((uint64 epoch, address debtor, address creditor, uint256 cumulative, uint64 nonce) v, bytes signature)",
  "function settleFromStake(uint64 epoch, address debtor, address creditor) returns (uint256)", "function settledHistoryOf(address) view returns (uint256)", "function lossOf(uint64,address,address) view returns (uint256)",
  "error BadSignature()", "error WrongPhase()", "error OverLimit()",
]);
type Acct = ReturnType<typeof privateKeyToAccount>;
async function tx(label: string, account: Acct, address: Address, functionName: string, args: readonly unknown[] = [], fallbackGas = 250_000n) {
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
const hbar = async (a: Address) => Number(await pub.getBalance({ address: a })) / 1e18;
const voucherSig = (signer: Acct, v: { epoch: bigint; debtor: Address; creditor: Address; cumulative: bigint; nonce: bigint }) =>
  signer.signTypedData({
    domain: { name: "X407", version: "1", chainId: 296, verifyingContract: CIRCLE },
    types: { Voucher: [{ name: "epoch", type: "uint64" }, { name: "debtor", type: "address" }, { name: "creditor", type: "address" }, { name: "cumulative", type: "uint256" }, { name: "nonce", type: "uint64" }] },
    primaryType: "Voucher", message: v,
  });
const epochStart = async (e: number) => Number(await read<bigint>(CIRCLE, "epochStart", [BigInt(e)]));
const waitUntil = async (t: number, what: string) => { if (t > now()) { console.log(`waiting ${t - now()}s for ${what}`); await sleep(t - now()); } };

console.log(`circle v2 ${CIRCLE}\ncreditor/TEST ${test.address}\ndebtor ${debtor.address}\ndelegate keys ${d1.address} (old), ${d2.address} (new)`);
const hb0 = await hbar(test.address);
// 1) members
if ((await hbar(debtor.address)) < 1.2) {
  const gas = await pub.estimateGas({ account: test, to: debtor.address, value: 2_500_000_000_000_000_000n });
  const h = await createWalletClient({ account: test, chain, transport: http() }).sendTransaction({ to: debtor.address, value: 2_500_000_000_000_000_000n, chain, gas: (gas * 13n) / 10n });
  await pub.waitForTransactionReceipt({ hash: h }); console.log(`TEST sends 2.5 HBAR to the debtor | est.gas ${gas} | ${h}`);
}
if ((await read<bigint>(USD, "balanceOf", [test.address])) < 20n * U) await tx("TEST mUSD faucet", test, USD, "faucet", [test.address, 50n * U]);
await tx("TEST approves the v2 circle", test, USD, "approve", [CIRCLE, 100n * U]);
await tx("TEST joins v2 (stake 20 mUSD)", test, CIRCLE, "join", [20n * U], 400_000n);
await tx("debtor mUSD faucet", debtor, USD, "faucet", [debtor.address, 50n * U]);
await tx("debtor approves the v2 circle", debtor, USD, "approve", [CIRCLE, 100n * U]);
await tx("debtor joins v2 (stake 20 mUSD)", debtor, CIRCLE, "join", [20n * U], 400_000n);

// 2) opt-in and delegate key (the key starts from the next epoch)
await tx("debtor opts in to auto-settle", debtor, CIRCLE, "setAutoSettle", [true], 120_000n);
await tx("debtor names voucher delegate key 1", debtor, CIRCLE, "setVoucherSigner", [d1.address], 160_000n);
const [, from1] = await read<[Address, bigint]>(CIRCLE, "pendingVoucherSigner", [debtor.address]);
const A1 = Number(from1);
console.log("delegate 1 valid from epoch", A1, "| signer now:", await read<Address>(CIRCLE, "voucherSignerOf", [debtor.address]));
await waitUntil((await epochStart(A1)) + 3, `epoch ${A1} (Open)`);

// 3) epoch A1: the delegate signs, the creditor submits; the debtor rotates the key
const v1 = { epoch: BigInt(A1), debtor: debtor.address, creditor: test.address, cumulative: 10n * U, nonce: 1n };
await tx("creditor registers a 10 mUSD voucher signed by delegate key 1", test, CIRCLE, "registerVoucher", [v1, await voucherSig(d1, v1)], 300_000n);
await tx("debtor rotates the voucher key to delegate 2", debtor, CIRCLE, "setVoucherSigner", [d2.address], 160_000n);
const [, from2] = await read<[Address, bigint]>(CIRCLE, "pendingVoucherSigner", [debtor.address]);
const A2 = Number(from2);
console.log("delegate 2 valid from epoch", A2, "| exposure of the debtor:", String(await read<bigint>(CIRCLE, "exposure", [debtor.address])));
await waitUntil((await epochStart(A2)) + 3, `epoch ${A2} (Open)`);

// 4) epoch A2: the old key is refused (eth_call), the new key works (tx)
const vOld = { epoch: BigInt(A2), debtor: debtor.address, creditor: test.address, cumulative: 1n * U, nonce: 1n };
const refused = await pub.simulateContract({ address: CIRCLE, abi, functionName: "registerVoucher", args: [vOld, await voucherSig(d1, vOld)], account: test }).then(() => "ACCEPTED (unexpected)", (e: { cause?: { data?: { errorName?: string }; errorName?: string }; shortMessage?: string }) => `refused: ${e.cause?.data?.errorName ?? e.cause?.errorName ?? e.shortMessage}`);
console.log("old delegate key 1 in epoch", A2, "->", refused, "(eth_call, no tx)");
const vNew = { epoch: BigInt(A2), debtor: debtor.address, creditor: test.address, cumulative: 2n * U, nonce: 1n };
await tx("creditor registers a 2 mUSD voucher signed by delegate key 2", test, CIRCLE, "registerVoucher", [vNew, await voucherSig(d2, vNew)], 300_000n);

// 5) nobody pays: after Final the stake covers the edges, the debtor stays Active
console.log("auto-settle counts for epoch", A1, ":", await read<boolean>(CIRCLE, "autoSettleCounts", [debtor.address, BigInt(A1)]));
for (const e of [A1, A2]) {
  await waitUntil((await epochStart(e)) + EPOCH + CLEARING + PAYMENT + 3, `Final of epoch ${e}`);
  const before = await read<bigint>(USD, "balanceOf", [test.address]);
  await tx(`anyone runs settleFromStake for epoch ${e}`, test, CIRCLE, "settleFromStake", [BigInt(e), debtor.address, test.address], 300_000n);
  const after = await read<bigint>(USD, "balanceOf", [test.address]);
  console.log(`epoch ${e}: creditor received ${Number(after - before) / 1e6} mUSD | debtor status ${await read<number>(CIRCLE, "statusOf", [debtor.address])} (2 = Active) | stake ${Number(await read<bigint>(CIRCLE, "stakeOf", [debtor.address])) / 1e6} | history ${await read<bigint>(CIRCLE, "settledHistoryOf", [debtor.address])} | loss ${await read<bigint>(CIRCLE, "lossOf", [BigInt(e), debtor.address, test.address])}`);
}
console.log("TEST HBAR spent in this demo:", (hb0 - (await hbar(test.address))).toFixed(3), "| left:", (await hbar(test.address)).toFixed(3));
console.log("done");
