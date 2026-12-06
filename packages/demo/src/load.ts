// pnpm demo:load — one epoch with about 200 asymmetric obligations among 18 members on a local chain; gas of every step.
// A local simulation: gas units are those of the EVM on anvil, the HBAR projection uses the gas price Hashio reports now.
import { signVoucher } from "@x407/sdk/barter";
import { chainCircle } from "@x407/solver/chain";
import { runOnce } from "@x407/solver/run";
import { formatEther, parseAbiItem, type Address } from "viem";
import { accountAt, circleAbi, events, keyOf, mUSD, startLocal, U } from "./local.js";

const MEMBERS = 18;
const OBLIGATIONS = 200;
const DEFAULTERS = 2; // the last two members never pay
const STAKE = BigInt(1000);

// Deterministic pseudo-random numbers, so every run is the same.
let seed = 407;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);

type Stat = { n: number; min: bigint; avg: bigint; max: bigint; total: bigint };
const stat = (xs: bigint[]): Stat => ({ n: xs.length, min: xs.reduce((a, b) => (a < b ? a : b)), max: xs.reduce((a, b) => (a > b ? a : b)), total: xs.reduce((a, b) => a + b, BigInt(0)), avg: xs.reduce((a, b) => a + b, BigInt(0)) / BigInt(xs.length) });

async function hashioGasPrice() {
  try {
    const res = await fetch("https://testnet.hashio.io/api", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_gasPrice", params: [] }), signal: AbortSignal.timeout(10_000) });
    return BigInt(((await res.json()) as { result: string }).result);
  } catch {
    return undefined;
  }
}

async function main() {
  const t0 = Date.now();
  const L = await startLocal(Number(process.env.X407_DEMO_PORT) || 18548);
  const { c, reader, send, read, goTo, genesis, epochLength, clearingWindow, paymentWindow } = L;
  const members = Array.from({ length: MEMBERS }, (_, i) => ({ account: accountAt(i + 1), index: i }));
  for (const m of members) await L.enroll(m.account, STAKE, BigInt(4000));
  const epoch = await read<bigint>(c.X407Circle, circleAbi, "currentEpoch");
  console.log(`${MEMBERS} members, stake ${STAKE} mUSD each (limit ${Number(STAKE) * 0.8}). Epoch ${epoch}.`);

  // Obligations: an explicit ring of the first 8 members (to measure the longest cycle), then random asymmetric edges.
  const edges = new Map<string, { d: number; cr: number; amount: bigint }>();
  for (let i = 0; i < 8; i++) edges.set(`${i}|${(i + 1) % 8}`, { d: i, cr: (i + 1) % 8, amount: BigInt(40 + i) });
  while (edges.size < OBLIGATIONS) {
    const d = Math.floor(rnd() * MEMBERS);
    const cr = Math.floor(rnd() * MEMBERS);
    if (d === cr || edges.has(`${d}|${cr}`)) continue;
    edges.set(`${d}|${cr}`, { d, cr, amount: BigInt(1 + Math.floor(rnd() ** 2 * 30)) }); // skewed: many small, a few large
  }

  const gas = { register: [] as bigint[], clear: new Map<number, bigint[]>(), settle: [] as bigint[], slash: [] as bigint[] };
  for (const e of edges.values()) {
    const debtor = members[e.d]!.account;
    const voucher = { epoch, debtor: debtor.address, creditor: members[e.cr]!.account.address, cumulative: e.amount * U, nonce: BigInt(1) };
    const r = await send(L.deployer, c.X407Circle, circleAbi, "registerVoucher", [voucher, await signVoucher(c.X407Circle, voucher, debtor)]);
    gas.register.push(r.gasUsed);
  }
  const gross = [...edges.values()].reduce((s, e) => s + e.amount, BigInt(0));
  console.log(`registered ${edges.size} vouchers, gross ${gross} mUSD`);

  const pairs = async () => (await reader.getLogs({ address: c.X407Circle, event: parseAbiItem(events.voucher), fromBlock: BigInt(0) })).map((l) => ({ epoch: Number(l.args.epoch), debtor: l.args.debtor!, creditor: l.args.creditor! }));
  const keeper = chainCircle({ circle: c.X407Circle, privateKey: keyOf(L.deployer), rpcUrl: L.chainUrl, pairs, pollMs: 50 });

  const start = genesis + (epoch - BigInt(1)) * epochLength;
  await goTo(start + epochLength + BigInt(1));
  const t1 = Date.now();
  const actions = await runOnce(keeper); // clears cycle after cycle until none is left
  const solverMs = Date.now() - t1;
  const cleared = actions.filter((a) => a.kind === "clear");
  const errors = actions.filter((a) => a.kind === "error");
  for (const a of cleared) {
    const rc = await reader.getTransactionReceipt({ hash: (a as { txHash: `0x${string}` }).txHash });
    const n = (a as { members: string[] }).members.length;
    gas.clear.set(n, [...(gas.clear.get(n) ?? []), rc.gasUsed]);
  }
  const clearedSum = cleared.reduce((s, a) => s + BigInt((a as { amount: string }).amount) * BigInt((a as { members: string[] }).members.length), BigInt(0));
  console.log(`solver: ${cleared.length} cycles in ${(solverMs / 1000).toFixed(1)} s (local), cleared ${mUSD(clearedSum)} of ${gross} mUSD${errors.length ? `, ${errors.length} errors: ${(errors[0] as { message: string }).message}` : ""}`);

  await goTo(start + epochLength + clearingWindow + BigInt(1));
  const paying = new Set(members.slice(0, MEMBERS - DEFAULTERS).map((m) => m.account.address));
  let unpaid = 0;
  for (const e of edges.values()) {
    const d = members[e.d]!.account;
    const left = await read<bigint>(c.X407Circle, circleAbi, "remaining", [epoch, d.address, members[e.cr]!.account.address]);
    if (left === BigInt(0)) continue;
    if (!paying.has(d.address)) { unpaid++; continue; }
    gas.settle.push((await send(d, c.X407Circle, circleAbi, "settle", [epoch, members[e.cr]!.account.address])).gasUsed);
  }
  await goTo(start + epochLength + clearingWindow + paymentWindow + BigInt(1));
  const final = await runOnce(keeper); // the keeper takes the unpaid edges of the two defaulters from their stake
  for (const a of final.filter((x) => x.kind === "slash")) gas.slash.push((await reader.getTransactionReceipt({ hash: (a as { txHash: `0x${string}` }).txHash })).gasUsed);
  const clearedGas = [...gas.clear.values()].flat();

  const price = await hashioGasPrice();
  const hbar = (g: bigint) => (price ? Number(formatEther(g * price)).toFixed(4) : "n/a");
  const row = (name: string, s: Stat | undefined) => (s ? `| ${name} | ${s.n} | ${s.min} | ${s.avg} | ${s.max} | ${s.total} | ${hbar(s.avg)} | ${hbar(s.total)} |` : `| ${name} | 0 | | | | | | |`);
  console.log(`\nGas price at Hashio now: ${price ? `${Number(price) / 1e9} gwei (1 gas = ${formatEther(price)} HBAR)` : "unavailable (no network)"}`);
  console.log("\n| step | txs | min gas | avg gas | max gas | total gas | avg HBAR | total HBAR |\n|---|---|---|---|---|---|---|---|");
  console.log(row("registerVoucher", stat(gas.register)));
  for (const n of [...gas.clear.keys()].sort((a, b) => a - b)) console.log(row(`clearCycle, ${n} members`, stat(gas.clear.get(n)!)));
  console.log(row("clearCycle, all", clearedGas.length ? stat(clearedGas) : undefined));
  console.log(row("settle (cash)", gas.settle.length ? stat(gas.settle) : undefined));
  console.log(row("settleFromStake", gas.slash.length ? stat(gas.slash) : undefined));
  const all = [...gas.register, ...clearedGas, ...gas.settle, ...gas.slash];
  console.log(`\nWhole epoch: ${all.length} transactions, ${all.reduce((a, b) => a + b, BigInt(0))} gas, about ${hbar(all.reduce((a, b) => a + b, BigInt(0)))} HBAR (whoever sends them pays; a solver pays only for clearCycle).`);
  console.log(`Edges: ${edges.size}; edges left after clearing: ${gas.settle.length + unpaid}; paid in cash: ${gas.settle.length}; defaulted edges taken from stake: ${gas.slash.length} (${unpaid} unpaid).`);
  console.log(`Longest cycle cleared: ${Math.max(...gas.clear.keys())} members (the contract allows 2 to 8). Real time ${Math.round((Date.now() - t0) / 1000)} s.`);
}
main().then(() => process.exit(0), (e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
