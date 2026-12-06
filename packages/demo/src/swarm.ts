// pnpm demo:swarm — eight rule-based agents trade for four epochs on a local chain. Nobody calls the solver or the keeper by hand:
// one loop plays the clock, each agent follows its rules every 90 simulated seconds, and the same keeper pass as the live cron runs every pass.
import { signVoucher } from "@x407/sdk/barter";
import { chainCircle } from "@x407/solver/chain";
import { runOnce } from "@x407/solver/run";
import { parseAbiItem, parseEventLogs, type Address } from "viem";
import { accountAt, circleAbi, events, eventsAbi, keyOf, mUSD, startLocal, U } from "./local.js";

const EPOCHS = 4;
const NAMES = ["ada", "bo", "cy", "di", "eli", "fay", "gus", "mallory"];
const DEFAULTER = NAMES.length - 1; // mallory does not pay in epoch 3
const TICK = BigInt(90); // two passes in each 180 s window

async function main() {
  const t0 = Date.now();
  const L = await startLocal(Number(process.env.X407_DEMO_PORT) || 18547);
  const { c, reader, send, read, goTo, genesis, epochLength } = L;
  const agents = NAMES.map((name, i) => ({ name, account: accountAt(i + 1), index: i }));
  const nameOf = new Map(agents.map((a) => [a.account.address, a.name]));
  console.log(`Circle ${c.X407Circle} on a local chain. ${agents.length} agents join with a stake of 100 mUSD (limit 80).`);
  for (const a of agents) await L.enroll(a.account, BigInt(100));

  // Rules: every agent buys a service from the next agent in the ring and a smaller one from the agent three places on.
  // Amounts vary by agent and epoch. Mallory stops paying in epoch 3, and is then suspended and cannot trade again.
  const wants = (i: number, epoch: number) => [
    { to: (i + 1) % agents.length, amount: BigInt(5 + ((i * 7 + epoch * 3) % 11)) },
    { to: (i + 3) % agents.length, amount: BigInt(2 + ((i + epoch) % 5)) },
  ];
  const registered = new Set<string>();
  const start = (e: number) => genesis + BigInt(e - 1) * epochLength;
  const keeper = chainCircle({
    circle: c.X407Circle, privateKey: keyOf(L.deployer), rpcUrl: L.chainUrl, pollMs: 50,
    pairs: async () => (await reader.getLogs({ address: c.X407Circle, event: parseAbiItem(events.voucher), fromBlock: BigInt(0) })).map((l) => ({ epoch: Number(l.args.epoch), debtor: l.args.debtor!, creditor: l.args.creditor! })),
  });
  const owes = new Map<string, bigint[]>();
  const pairsSeen = () => [...registered].map((k) => k.split("|") as [string, string, string]);
  const actionsLog: string[] = [];

  const lastTime = start(EPOCHS) + epochLength * BigInt(2) + BigInt(180) + TICK * BigInt(2); // epoch 4 is Final at start+660
  for (let t = genesis + BigInt(5); t <= lastTime; t += TICK) {
    await goTo(t);
    const now = await read<bigint>(c.X407Circle, circleAbi, "currentEpoch");
    // Agents: in an Open epoch of the run, sign vouchers for what they want to buy (the creditor registers, as in the live flow).
    const open = Number(now);
    if (open >= 1 && open <= EPOCHS) {
      for (const a of agents) {
        if ((await read<number>(c.X407Circle, circleAbi, "statusOf", [a.account.address])) !== 2) continue; // suspended members stay out
        for (const w of wants(a.index, open)) {
          const key = `${open}|${a.account.address}|${agents[w.to]!.account.address}`;
          if (registered.has(key)) continue;
          const creditor = agents[w.to]!;
          const voucher = { epoch: BigInt(open), debtor: a.account.address, creditor: creditor.account.address, cumulative: w.amount * U, nonce: BigInt(1) };
          try {
            await send(creditor.account, c.X407Circle, circleAbi, "registerVoucher", [voucher, await signVoucher(c.X407Circle, voucher, a.account)]);
            registered.add(key);
            owes.set(String(open), [...(owes.get(String(open)) ?? []), w.amount]);
          } catch (e) {
            actionsLog.push(`epoch ${open}: ${a.name} -> ${creditor.name} refused (${(e as Error).message.split("\n")[0]})`);
            registered.add(key);
          }
        }
      }
    }
    // Agents: in a Payment phase, pay what is left on each edge they owe, except mallory in epoch 3.
    for (const [e, debtor, creditor] of pairsSeen()) {
      const epoch = BigInt(e);
      if ((await read<number>(c.X407Circle, circleAbi, "phaseOf", [epoch])) !== 3) continue;
      const left = await read<bigint>(c.X407Circle, circleAbi, "remaining", [epoch, debtor as Address, creditor as Address]);
      const who = agents.find((a) => a.account.address === debtor)!;
      if (left === BigInt(0) || (who.index === DEFAULTER && Number(e) === 3)) continue;
      await send(who.account, c.X407Circle, circleAbi, "settle", [epoch, creditor as Address]);
    }
    // The keeper pass: the same code the live cron runs (clears in Clearing, takes from stake in Final).
    for (const a of await runOnce(keeper)) if (a.kind === "error") actionsLog.push(`keeper: ${a.message}`);
  }

  const logs = parseEventLogs({ abi: eventsAbi, logs: await reader.getLogs({ address: c.X407Circle, fromBlock: BigInt(0) }) });
  const row = (e: number) => {
    const of = logs.filter((l) => Number((l.args as { epoch: bigint }).epoch) === e);
    const sum = (name: string, f: (a: never) => bigint) => of.filter((l) => l.eventName === name).reduce((s, l) => s + f(l.args as never), BigInt(0));
    const gross = sum("VoucherRegistered", (a: { increase: bigint }) => a.increase);
    const cleared = sum("CycleCleared", (a: { amount: bigint; members: Address[] }) => a.amount * BigInt(a.members.length));
    const paid = sum("Paid", (a: { amount: bigint }) => a.amount);
    const slashed = sum("Slashed", (a: { amount: bigint }) => a.amount);
    const defaults = of.filter((l) => l.eventName === "Slashed").map((l) => nameOf.get((l.args as { debtor: Address }).debtor) ?? "?");
    const cycles = of.filter((l) => l.eventName === "CycleCleared").length;
    return { e, vouchers: of.filter((l) => l.eventName === "VoucherRegistered").length, gross, cycles, cleared, paid, slashed, defaults };
  };
  console.log("\nepoch | vouchers | gross | cycles | cleared | ratio | paid in cash | taken from stake | defaults");
  const rows = Array.from({ length: EPOCHS }, (_, i) => row(i + 1));
  for (const r of rows) console.log(`${String(r.e).padStart(5)} | ${String(r.vouchers).padStart(8)} | ${mUSD(r.gross).padStart(5)} | ${String(r.cycles).padStart(6)} | ${mUSD(r.cleared).padStart(7)} | ${(r.gross ? Math.round(Number((r.cleared * BigInt(1000)) / r.gross)) / 10 : 0).toFixed(1).padStart(4)}% | ${mUSD(r.paid).padStart(12)} | ${mUSD(r.slashed).padStart(16)} | ${r.defaults.join(", ") || "none"}`);
  const total = rows.reduce((s, r) => ({ g: s.g + r.gross, c: s.c + r.cleared, p: s.p + r.paid, s: s.s + r.slashed }), { g: BigInt(0), c: BigInt(0), p: BigInt(0), s: BigInt(0) });
  console.log(`total | ${String(rows.reduce((s, r) => s + r.vouchers, 0)).padStart(8)} | ${mUSD(total.g).padStart(5)} |        | ${mUSD(total.c).padStart(7)} | ${(Math.round(Number((total.c * BigInt(1000)) / total.g)) / 10).toFixed(1).padStart(4)}% | ${mUSD(total.p).padStart(12)} | ${mUSD(total.s).padStart(16)} |`);
  const status = await Promise.all(agents.map(async (a) => `${a.name}=${["None", "Pending", "Active", "Suspended"][await read<number>(c.X407Circle, circleAbi, "statusOf", [a.account.address])]}`));
  console.log(`status: ${status.join(" ")}`);
  for (const l of actionsLog) console.log(`note: ${l}`);
  // Checks: gross = cleared + paid + taken from stake + what a default left unpaid is covered, so nothing may be unaccounted for.
  const check = (ok: boolean, what: string) => { if (!ok) throw new Error(`Check failed: ${what}`); };
  check(rows.every((r) => r.gross > BigInt(0)) || rows[3]!.gross === BigInt(0), "every epoch traded (epoch 4 may be empty after the default)");
  check(rows[2]!.defaults.includes("mallory"), "mallory defaulted in epoch 3 and was taken from stake");
  check(total.c + total.p + total.s === total.g, "cleared + paid + taken from stake = gross debt");
  console.log(`\nsimulated time ${Number(lastTime - genesis)} s in ${Math.round((Date.now() - t0) / 1000)} s of real time (local simulation, not testnet)`);
}
main().then(() => process.exit(0), (e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
