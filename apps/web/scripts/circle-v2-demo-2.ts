// Second live demo on the X407CircleV2 demo circle (see deployments "circleV2Demo"): a member defaults WITHOUT auto-settle and is
// Suspended, then comes back with a fresh stake and a limit that starts from the bottom (reactivation); then a relayer submits an exit
// that the member signed with a maximum fee (the fee comes out of the member's stake) and the whole stake is paid out.
// Usage (from apps/web, Bun): bun scripts/circle-v2-demo-2.ts      Keys come from <workspace>/.secrets and are never printed. Testnet only.
import { readFileSync } from "node:fs";
import { createPublicClient, createWalletClient, defineChain, getAddress, http, parseAbi, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";

const SEC = process.env.X407_SECRETS ?? "../../../../.secrets";
const DEPLOY = JSON.parse(readFileSync("../../packages/contracts/deployments/hedera-testnet.json", "utf8"));
const USD = getAddress(DEPLOY.contracts.MockUSD.address);
const CIRCLE = getAddress(DEPLOY.circleV2Demo.contract.address);
const EPOCH = DEPLOY.circleV2Demo.params.epochLength as number, CLEARING = DEPLOY.circleV2Demo.params.clearingWindow as number, PAYMENT = DEPLOY.circleV2Demo.params.paymentWindow as number;
const chain = defineChain({ id: 296, name: "Hedera testnet", nativeCurrency: { name: "HBAR", symbol: "HBAR", decimals: 18 }, rpcUrls: { default: { http: ["https://testnet.hashio.io/api"] } } });
const pub = createPublicClient({ chain, transport: http() });
const U = 1_000_000n;
const sleep = (s: number) => new Promise((r) => setTimeout(r, Math.max(0, s) * 1000));
const now = () => Math.floor(Date.now() / 1000);
const asKey = (k: string) => (k.startsWith("0x") ? k : `0x${k}`) as Hex;
const test = privateKeyToAccount(asKey(JSON.parse(readFileSync(`${SEC}/hedera-testnet.json`, "utf8")).test.privateKey)); // creditor and relayer
const debtor = privateKeyToAccount(JSON.parse(readFileSync(`${SEC}/circle-v2-demo.json`, "utf8")).debtor);

const ACTION = "(address member, uint8 kind, uint64 epoch, address counterparty, uint256 amount, uint256 maxFee, uint256 nonce, uint64 deadline)";
const abi = parseAbi([
  "function approve(address spender, uint256 amount) returns (bool)", "function balanceOf(address) view returns (uint256)",
  "function statusOf(address) view returns (uint8)", "function stakeOf(address) view returns (uint256)", "function creditLimit(address) view returns (uint256)", "function exposure(address) view returns (uint256)",
  "function settledHistoryOf(address) view returns (uint256)", "function lossOwedOf(address) view returns (uint256)", "function defaultedOf(address) view returns (uint256)", "function isMember(address) view returns (bool)",
  "function currentEpoch() view returns (uint64)", "function epochStart(uint64) view returns (uint64)", "function autoSettleSince(address) view returns (uint64)", "function setAutoSettle(bool enabled)",
  "function registerVoucher((uint64 epoch, address debtor, address creditor, uint256 cumulative, uint64 nonce) v, bytes signature)",
  "function settle(uint64 epoch, address creditor) returns (uint256)", "function settleFromStake(uint64 epoch, address debtor, address creditor) returns (uint256)",
  "function reactivate(uint256 freshStake)", "function repayLoss(uint64 epoch, address debtor, address creditor) returns (uint256)",
  `function requestExitFor(${ACTION} a, bytes signature, uint256 fee)`, `function completeExitFor(${ACTION} a, bytes signature, uint256 fee) returns (uint256)`,
  "function actionNonceOf(address) view returns (uint256)", "function exitEpochOf(address) view returns (uint64)", "function canCompleteExit(address) view returns (bool)",
  "error StakeTooLow()", "error NothingToRepay()", "error ExitEpochNotFinal()", "error LossOpen()", "error DebtOpen()", "error FeeTooHigh()", "error NotSuspended()",
]);
type Acct = ReturnType<typeof privateKeyToAccount>;
async function tx(label: string, account: Acct, address: Address, functionName: string, args: readonly unknown[] = [], fallbackGas = 300_000n) {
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
/** eth_call that must revert: prints the error name (no transaction). */
async function refused(label: string, account: Acct, functionName: string, args: readonly unknown[]) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const res = await pub.simulateContract({ address: CIRCLE, abi, functionName, args, account } as any).then(() => "ACCEPTED (unexpected)", (e: { cause?: { data?: { errorName?: string }; errorName?: string }; shortMessage?: string }) => `refused: ${e.cause?.data?.errorName ?? e.cause?.errorName ?? e.shortMessage}`);
  console.log(`${label} -> ${res} (eth_call, no tx)`);
}
const hbar = async (a: Address) => Number(await pub.getBalance({ address: a })) / 1e18;
const m = (v: bigint) => `${Number(v) / 1e6} mUSD`;
const epochStart = async (e: number) => Number(await read<bigint>(CIRCLE, "epochStart", [BigInt(e)]));
const waitUntil = async (t: number, what: string) => { if (t > now()) { console.log(`waiting ${t - now()}s for ${what}`); await sleep(t - now()); } };
const domain = { name: "X407", version: "1", chainId: 296, verifyingContract: CIRCLE } as const;
const voucher = (epoch: number, cumulative: bigint) => ({ epoch: BigInt(epoch), debtor: debtor.address, creditor: test.address, cumulative, nonce: 1n });
const signVoucher = (v: ReturnType<typeof voucher>) => debtor.signTypedData({
  domain, types: { Voucher: [{ name: "epoch", type: "uint64" }, { name: "debtor", type: "address" }, { name: "creditor", type: "address" }, { name: "cumulative", type: "uint256" }, { name: "nonce", type: "uint64" }] }, primaryType: "Voucher", message: v,
});
const signAction = (a: { member: Address; kind: number; epoch: bigint; counterparty: Address; amount: bigint; maxFee: bigint; nonce: bigint; deadline: bigint }) => debtor.signTypedData({
  domain, types: { Action: [{ name: "member", type: "address" }, { name: "kind", type: "uint8" }, { name: "epoch", type: "uint64" }, { name: "counterparty", type: "address" }, { name: "amount", type: "uint256" }, { name: "maxFee", type: "uint256" }, { name: "nonce", type: "uint256" }, { name: "deadline", type: "uint64" }] }, primaryType: "Action", message: a,
});
const snapshot = async (label: string) => console.log(`[${label}] status ${await read<number>(CIRCLE, "statusOf", [debtor.address])} (2 Active, 3 Suspended) | stake ${m(await read<bigint>(CIRCLE, "stakeOf", [debtor.address]))} | limit ${m(await read<bigint>(CIRCLE, "creditLimit", [debtor.address]))} | history ${m(await read<bigint>(CIRCLE, "settledHistoryOf", [debtor.address]))} | defaulted ${m(await read<bigint>(CIRCLE, "defaultedOf", [debtor.address]))} | loss owed ${m(await read<bigint>(CIRCLE, "lossOwedOf", [debtor.address]))}`);

console.log(`circle v2 demo ${CIRCLE}\ncreditor + relayer/TEST ${test.address}\nmember ${debtor.address}`);
const hb0 = await hbar(test.address);
await snapshot("start");

// ---- (b) default without auto-settle, Suspended, reactivation
if ((await read<bigint>(CIRCLE, "autoSettleSince", [debtor.address])) !== 0n) await tx("member turns auto-settle off", debtor, CIRCLE, "setAutoSettle", [false], 120_000n);
let E = Number(await read<bigint>(CIRCLE, "currentEpoch"));
if (now() - (await epochStart(E)) > 40) { E += 1; await waitUntil((await epochStart(E)) + 3, `epoch ${E} (Open)`); }
console.log("epoch E =", E);
const v1 = voucher(E, 3n * U);
await tx("creditor registers a 3 mUSD voucher of the member (epoch E)", test, CIRCLE, "registerVoucher", [v1, await signVoucher(v1)]);
await waitUntil((await epochStart(E)) + EPOCH + CLEARING + 3, `Payment phase of epoch ${E}`);
await tx("member pays the 3 mUSD in cash (settled history grows)", debtor, CIRCLE, "settle", [BigInt(E), test.address], 160_000n);
await snapshot("after cash payment");
const E1 = Number(await read<bigint>(CIRCLE, "currentEpoch"));
const v2 = voucher(E1, 5n * U);
await tx(`creditor registers a 5 mUSD voucher of the member (epoch ${E1}), which the member will not pay`, test, CIRCLE, "registerVoucher", [v2, await signVoucher(v2)]);
await waitUntil((await epochStart(E1)) + EPOCH + CLEARING + PAYMENT + 3, `Final of epoch ${E1}`);
await tx(`anyone runs settleFromStake for epoch ${E1}: the member did not opt in`, test, CIRCLE, "settleFromStake", [BigInt(E1), debtor.address, test.address]);
await snapshot("after the default");
await refused("member tries to reactivate with a fresh stake that is too small", debtor, "reactivate", [1n * U]);
await refused("repayLoss on this edge", test, "repayLoss", [BigInt(E1), debtor.address, test.address]);
await tx("member reactivates with a fresh stake of 7 mUSD", debtor, CIRCLE, "reactivate", [7n * U]);
await snapshot("after reactivation");

// ---- (a) + (c) exit through a relayer with a signed maximum fee
const FEE_MAX = 50_000n, FEE = 40_000n;
const act = async (kind: number) => ({ member: debtor.address, kind, epoch: 0n, counterparty: "0x0000000000000000000000000000000000000000" as Address, amount: 0n, maxFee: FEE_MAX, nonce: await read<bigint>(CIRCLE, "actionNonceOf", [debtor.address]), deadline: BigInt(now() + 3600) });
const a1 = await act(3);
await tx("relayer (TEST) submits the member's signed exit request, fee 0.04 mUSD of a signed maximum 0.05", test, CIRCLE, "requestExitFor", [a1, await signAction(a1), FEE]);
const X = Number(await read<bigint>(CIRCLE, "exitEpochOf", [debtor.address]));
console.log("exit requested in epoch", X, "| isMember now:", await read<boolean>(CIRCLE, "isMember", [debtor.address]), "| stake", m(await read<bigint>(CIRCLE, "stakeOf", [debtor.address])));
const a2 = await act(4);
const sig2 = await signAction(a2);
await refused("completeExitFor before the exit epoch is Final", test, "completeExitFor", [a2, sig2, FEE]);
await waitUntil((await epochStart(X)) + EPOCH + CLEARING + PAYMENT + 3, `Final of epoch ${X}`);
const memberBefore = await read<bigint>(USD, "balanceOf", [debtor.address]), relayerBefore = await read<bigint>(USD, "balanceOf", [test.address]);
await tx("relayer completes the exit: the whole stake is paid out, minus the fee", test, CIRCLE, "completeExitFor", [a2, sig2, FEE]);
console.log(`member received ${m((await read<bigint>(USD, "balanceOf", [debtor.address])) - memberBefore)} | relayer received ${m((await read<bigint>(USD, "balanceOf", [test.address])) - relayerBefore)} | stake now ${m(await read<bigint>(CIRCLE, "stakeOf", [debtor.address]))} | status ${await read<number>(CIRCLE, "statusOf", [debtor.address])} (0 = None)`);
console.log("TEST HBAR spent in this demo:", (hb0 - (await hbar(test.address))).toFixed(3), "| left:", (await hbar(test.address)).toFixed(3), "| member HBAR left:", (await hbar(debtor.address)).toFixed(3));
console.log("done");
