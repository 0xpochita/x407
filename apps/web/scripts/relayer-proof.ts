// Hedera testnet only: signed member actions submitted by a relayer.
// Run from apps/web with X407_PROOF_PATH set; keys come from X407_SECRETS and are never printed.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createPublicClient, createWalletClient, defineChain, http, parseAbi, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { PHASE, retryEstimate, waitForPhase } from "../../../packages/demo/src/phase";

const output = process.env.X407_PROOF_PATH;
if (!output || existsSync(output)) throw new Error("Set X407_PROOF_PATH to a new evidence file");
const sec = process.env.X407_SECRETS ?? "../../../../.secrets";
const keys = JSON.parse(readFileSync(`${sec}/hedera-testnet.json`, "utf8"));
const account = (key: string) => privateKeyToAccount((key.startsWith("0x") ? key : `0x${key}`) as Hex);
const relayer = account(keys.test.privateKey), member = account(keys.borrower.privateKey);
const circle = "0xc8507f241d588bceb190697d82ff66154c15e049" as Address;
const token = "0x6d23a2735ee17db79b5b0e0a6ed9df0292e8724b" as Address;
const chain = defineChain({ id: 296, name: "Hedera testnet", nativeCurrency: { name: "HBAR", symbol: "HBAR", decimals: 18 }, rpcUrls: { default: { http: ["https://testnet.hashio.io/api"] } } });
const client = createPublicClient({ chain, transport: http() });
const abi = parseAbi([
  "function statusOf(address) view returns(uint8)", "function stakeOf(address) view returns(uint256)", "function exposure(address) view returns(uint256)",
  "function balanceOf(address) view returns(uint256)", "function allowance(address,address) view returns(uint256)", "function lossOwedOf(address) view returns(uint256)",
  "function currentEpoch() view returns(uint64)", "function phaseOf(uint64) view returns(uint8)", "function actionNonceOf(address) view returns(uint256)",
  "function remaining(uint64,address,address) view returns(uint256)", "function reactivate(uint256)",
  "function registerVoucher((uint64 epoch,address debtor,address creditor,uint256 cumulative,uint64 nonce),bytes)",
  "function settleFor((address member,uint8 kind,uint64 epoch,address counterparty,uint256 amount,uint256 maxFee,uint256 nonce,uint64 deadline),bytes,uint256) returns(uint256)",
  "function withdrawStakeFor((address member,uint8 kind,uint64 epoch,address counterparty,uint256 amount,uint256 maxFee,uint256 nonce,uint64 deadline),bytes,uint256)",
]);
const sleep = (seconds: number) => new Promise((resolve) => setTimeout(resolve, seconds * 1000));
const read = async (addr: Address, functionName: string, args: readonly unknown[] = []) => client.readContract({ address: addr, abi, functionName, args } as never) as Promise<bigint>;
const initial = await client.getBalance({ address: relayer.address });
const proof: { transactions: { label: string; hash: Hex; status: string }[]; [key: string]: unknown } = { circle, relayer: relayer.address, member: member.address, testBalanceBefore: initial, transactions: [] };
const save = () => writeFileSync(output, JSON.stringify(proof, (_, v) => typeof v === "bigint" ? v.toString() : v, 2));
const deadline = Date.UTC(2026, 11, 6, 16, 15);
const tx = async (label: string, functionName: string, args: readonly unknown[]) => {
  if (Date.now() >= deadline) throw new Error("Local deadline reached; no further transaction");
  const request = { address: circle, abi, functionName, args, account: relayer } as never;
  const gas = await client.estimateContractGas(request), price = await client.getGasPrice();
  const balance = await client.getBalance({ address: relayer.address }), maxCost = gas * 13n / 10n * price;
  if (initial - balance + maxCost > 3n * 10n ** 18n || balance - maxCost < 15n * 10n ** 18n) throw new Error(`Budget guard ${label}`);
  const hash = await createWalletClient({ account: relayer, chain, transport: http() }).writeContract({ ...(request as object), gas: gas * 13n / 10n } as never);
  const item = { label, hash, status: "broadcast" }; proof.transactions.push(item); save();
  const receipt = await client.waitForTransactionReceipt({ hash }); item.status = receipt.status; save();
  if (receipt.status !== "success") throw new Error(`Mined revert; do not retry ${hash}`);
  console.log(label, hash, receipt.status);
};
const state = async (epoch: bigint) => ({ memberStake: await read(circle, "stakeOf", [member.address]), memberExposure: await read(circle, "exposure", [member.address]), memberCash: await read(token, "balanceOf", [member.address]), relayerCash: await read(token, "balanceOf", [relayer.address]), nonce: await read(circle, "actionNonceOf", [member.address]), remaining: await read(circle, "remaining", [epoch, member.address, relayer.address]) });
const phase = async (epoch: bigint) => Number(await read(circle, "phaseOf", [epoch]));
const nextOpen = async () => { const start = await read(circle, "currentEpoch"); for (let i = 0; i < 240; i++) { const e = await read(circle, "currentEpoch"); if (e > start && await phase(e) === PHASE.Open) return e; await sleep(2); } throw new Error("Open epoch not reached"); };
const actionTypes = { Action: [{ name: "member", type: "address" }, { name: "kind", type: "uint8" }, { name: "epoch", type: "uint64" }, { name: "counterparty", type: "address" }, { name: "amount", type: "uint256" }, { name: "maxFee", type: "uint256" }, { name: "nonce", type: "uint256" }, { name: "deadline", type: "uint64" }] } as const;
const domain = { name: "X407", version: "1", chainId: 296, verifyingContract: circle } as const;
const signAction = async (kind: number, epoch: bigint, amount: bigint) => {
  const block = await client.getBlock();
  const action = { member: member.address, kind, epoch, counterparty: relayer.address, amount, maxFee: 0n, nonce: await read(circle, "actionNonceOf", [member.address]), deadline: block.timestamp + 1800n };
  const signature = await member.signTypedData({ domain, types: actionTypes, primaryType: "Action", message: action });
  return { action, signature };
};
if (Number(await read(circle, "statusOf", [member.address])) !== 2 || await read(circle, "stakeOf", [member.address]) < 500_000n || await read(circle, "exposure", [member.address]) !== 0n) throw new Error("Member not ready");
if (await read(token, "balanceOf", [member.address]) < 100_000n || await read(token, "allowance", [member.address, circle]) < 100_000n) throw new Error("Member cash or allowance too low");
if (Number(await read(circle, "statusOf", [relayer.address])) === 3) {
  if (await read(circle, "lossOwedOf", [relayer.address]) !== 0n || await read(token, "allowance", [relayer.address, circle]) < 1_500_000n) throw new Error("Relayer cannot reactivate");
  await tx("reactivate relayer", "reactivate", [1_500_000n]);
}
if (Number(await read(circle, "statusOf", [relayer.address])) !== 2) throw new Error("Relayer must be active creditor");
const epoch = await nextOpen(); proof.epoch = epoch; save();
const voucher = { epoch, debtor: member.address, creditor: relayer.address, cumulative: 100_000n, nonce: 1n };
const sig = await member.signTypedData({ domain, types: { Voucher: [{ name: "epoch", type: "uint64" }, { name: "debtor", type: "address" }, { name: "creditor", type: "address" }, { name: "cumulative", type: "uint256" }, { name: "nonce", type: "uint64" }] }, primaryType: "Voucher", message: voucher });
await tx("register voucher", "registerVoucher", [voucher, sig]);
proof.beforeSettle = await state(epoch); save();
const observed = await waitForPhase({ read: () => phase(epoch), atLeast: PHASE.Payment, sleep });
if (observed !== PHASE.Payment) throw new Error("Missed Payment; stop");
const settle = await signAction(1, epoch, 100_000n);
await retryEstimate(() => tx("settleFor", "settleFor", [settle.action, settle.signature, 0n]), { sleep, stillOpen: async () => await phase(epoch) === PHASE.Payment });
proof.afterSettle = await state(epoch); proof.beforeWithdraw = proof.afterSettle; save();
const withdraw = await signAction(2, epoch, 100_000n);
await tx("withdrawStakeFor", "withdrawStakeFor", [withdraw.action, withdraw.signature, 0n]);
proof.afterWithdraw = await state(epoch); proof.testBalanceAfter = await client.getBalance({ address: relayer.address }); save();
console.log("Done; verify receipts on mirror node", output);
