// Hedera testnet only. Run from apps/web with Bun; keys come from X407_SECRETS and are never printed.
// Uses a separate demo circle, and records each broadcast before waiting for its receipt.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createPublicClient, createWalletClient, defineChain, http, parseAbi, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { waitForPhase, retryEstimate, PHASE } from "../../../packages/demo/src/phase";

const sec = process.env.X407_SECRETS ?? "../../../../.secrets";
const output = process.env.X407_PROOF_PATH;
if (!output) throw new Error("Set X407_PROOF_PATH to a new evidence file");
if (existsSync(output)) throw new Error("Evidence exists; inspect it before resuming");
const keys = JSON.parse(readFileSync(`${sec}/hedera-testnet.json`, "utf8"));
const account = (key: string) => privateKeyToAccount((key.startsWith("0x") ? key : `0x${key}`) as Hex);
const debtor = account(keys.test.privateKey);
const creditor = account(keys.borrower.privateKey);
const circle = "0xc8507f241d588bceb190697d82ff66154c15e049" as Address;
const usd = "0x6d23a2735ee17db79b5b0e0a6ed9df0292e8724b" as Address;
const chain = defineChain({ id: 296, name: "Hedera testnet", nativeCurrency: { name: "HBAR", symbol: "HBAR", decimals: 18 }, rpcUrls: { default: { http: ["https://testnet.hashio.io/api"] } } });
const client = createPublicClient({ chain, transport: http() });
const abi = parseAbi([
  "function statusOf(address) view returns(uint8)", "function stakeOf(address) view returns(uint256)", "function creditLimit(address) view returns(uint256)",
  "function settledHistoryOf(address) view returns(uint256)", "function exposure(address) view returns(uint256)", "function reserveFund() view returns(uint256)",
  "function currentEpoch() view returns(uint64)", "function phaseOf(uint64) view returns(uint8)", "function lossOf(uint64,address,address) view returns(uint256)",
  "function lossOwedOf(address) view returns(uint256)", "function lossRepaid(uint64,address,address) view returns(uint256)",
  "function balanceOf(address) view returns(uint256)", "function allowance(address,address) view returns(uint256)", "function faucet(address,uint256)",
  "function approve(address,uint256) returns(bool)", "function join(uint256)", "function withdrawStake(uint256)",
  "function registerVoucher((uint64 epoch,address debtor,address creditor,uint256 cumulative,uint64 nonce),bytes)",
  "function settle(uint64,address) returns(uint256)", "function settleFromStake(uint64,address,address) returns(uint256)", "function repayLoss(uint64,address,address) returns(uint256)",
]);
const sleep = (seconds: number) => new Promise((resolve) => setTimeout(resolve, seconds * 1000));
const evidence: { transactions: { label: string; hash: Hex; status: string }[]; [key: string]: unknown } = { transactions: [], circle, debtor: debtor.address, creditor: creditor.address };
const save = () => writeFileSync(output, JSON.stringify(evidence, (_, v) => typeof v === "bigint" ? v.toString() : v, 2));
const read = async (address: Address, functionName: string, args: readonly unknown[] = []) => client.readContract({ address, abi, functionName, args } as never) as Promise<bigint>;
const initial = await client.getBalance({ address: debtor.address });
if (initial < 10n * 10n ** 18n) throw new Error("TEST balance below 10 HBAR");
const tx = async (label: string, who: typeof debtor, address: Address, functionName: string, args: readonly unknown[] = []) => {
  const request = { address, abi, functionName, args, account: who } as never;
  const gas = await client.estimateContractGas(request);
  const gasPrice = await client.getGasPrice();
  const balance = await client.getBalance({ address: debtor.address });
  const worst = who.address === debtor.address ? gas * 13n / 10n * gasPrice : 0n;
  if (initial - balance + worst > 6n * 10n ** 18n || balance - worst < 10n * 10n ** 18n) throw new Error(`Budget guard: ${label}`);
  const wallet = createWalletClient({ account: who, chain, transport: http() });
  const hash = await wallet.writeContract({ ...(request as object), gas: gas * 13n / 10n } as never);
  const entry = { label, hash, status: "broadcast" }; evidence.transactions.push(entry); save();
  const receipt = await client.waitForTransactionReceipt({ hash });
  entry.status = receipt.status; save();
  if (receipt.status !== "success") throw new Error(`${label}: mined revert ${hash}; do not retry`);
  console.log(label, hash, receipt.status);
};
const phase = async (epoch: bigint) => Number(await read(circle, "phaseOf", [epoch]));
const nextOpen = async () => {
  const start = await read(circle, "currentEpoch");
  for (let i = 0; i < 240; i++) {
    const e = await read(circle, "currentEpoch");
    if (e > start && await phase(e) === PHASE.Open) return e;
    await sleep(2);
  }
  throw new Error("Open epoch not reached");
};
const voucher = async (epoch: bigint, cumulative: bigint) => {
  const v = { epoch, debtor: debtor.address, creditor: creditor.address, cumulative, nonce: 1n };
  const signature = await debtor.signTypedData({ domain: { name: "X407", version: "1", chainId: 296, verifyingContract: circle }, types: { Voucher: [{ name: "epoch", type: "uint64" }, { name: "debtor", type: "address" }, { name: "creditor", type: "address" }, { name: "cumulative", type: "uint256" }, { name: "nonce", type: "uint64" }] }, primaryType: "Voucher", message: v });
  await tx("register voucher", debtor, circle, "registerVoucher", [v, signature]);
};
const state = async (epoch: bigint) => ({ stake: await read(circle, "stakeOf", [debtor.address]), limit: await read(circle, "creditLimit", [debtor.address]), history: await read(circle, "settledHistoryOf", [debtor.address]), loss: await read(circle, "lossOf", [epoch, debtor.address, creditor.address]), lossOwed: await read(circle, "lossOwedOf", [debtor.address]), lossRepaid: await read(circle, "lossRepaid", [epoch, debtor.address, creditor.address]), reserve: await read(circle, "reserveFund"), creditorBalance: await read(usd, "balanceOf", [creditor.address]) });

if (Number(await read(circle, "statusOf", [debtor.address])) !== 2 || await read(circle, "exposure", [debtor.address]) !== 0n) throw new Error("TEST must be active with no exposure");
if (await read(circle, "reserveFund") !== 0n) throw new Error("Nonzero reserve may cover loss; stop");
if (Number(await read(circle, "statusOf", [creditor.address])) !== 2) {
  if (await read(usd, "balanceOf", [creditor.address]) < 1_000_000n) await tx("creditor faucet", creditor, usd, "faucet", [creditor.address, 10_000_000n]);
  await tx("creditor approve", creditor, usd, "approve", [circle, 10_000_000n]);
  await tx("creditor join", creditor, circle, "join", [1_000_000n]);
}
if (await read(usd, "balanceOf", [debtor.address]) < 12_000_000n) await tx("debtor faucet", debtor, usd, "faucet", [debtor.address, 20_000_000n]);
await tx("debtor approve", debtor, usd, "approve", [circle, 20_000_000n]);
const first = await nextOpen(); evidence.historyEpoch = first; save();
await voucher(first, 10_000_000n);
const p = await waitForPhase({ read: () => phase(first), atLeast: PHASE.Payment, sleep });
if (p !== PHASE.Payment) throw new Error("Missed Payment; do not retry");
await retryEstimate(() => tx("cash history settle", debtor, circle, "settle", [first, creditor.address]), { sleep, stillOpen: async () => await phase(first) === PHASE.Payment });
const stake = await read(circle, "stakeOf", [debtor.address]);
if (stake <= 1_000_000n) throw new Error("Unexpected low stake");
await tx("reduce stake", debtor, circle, "withdrawStake", [stake - 1_000_000n]);
if (await read(circle, "creditLimit", [debtor.address]) < 1_500_000n) throw new Error("Insufficient credit limit");
const second = await nextOpen(); evidence.lossEpoch = second; save();
await voucher(second, 1_500_000n);
await waitForPhase({ read: () => phase(second), atLeast: PHASE.Final, sleep });
await tx("default", debtor, circle, "settleFromStake", [second, debtor.address, creditor.address]);
evidence.beforeRepay = await state(second); save();
if (await read(circle, "lossOf", [second, debtor.address, creditor.address]) !== 500_000n) throw new Error("Unexpected loss; stop");
await tx("repay loss", debtor, circle, "repayLoss", [second, debtor.address, creditor.address]);
evidence.afterRepay = await state(second); evidence.testBalanceAfter = await client.getBalance({ address: debtor.address }); save();
console.log("Complete; verify every transaction on the mirror node", output);
