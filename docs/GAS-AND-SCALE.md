# Gas and scale

**This is a local simulation.** The numbers below come from `pnpm demo:load` and `pnpm demo:swarm`, which run the real contracts and the real solver on a local Foundry chain (anvil, chain id 296) with the public anvil test keys. Gas is measured in EVM gas units on anvil. Hedera uses the same gas schedule for the EVM, but it prices and meters some operations differently, so treat the HBAR figures as estimates, not as testnet measurements. The testnet measurements at the end cover the epoch 178 four-member ring (voucher registration + cash settle) and the epoch 187 five-member ring cleared by the production keeper.

Reproduce: `pnpm demo:load` (about 30 s), `pnpm demo:swarm` (about 15 s). Both need Foundry and use deterministic inputs, so every run gives the same numbers.

## Load test: one epoch, 200 obligations

18 members, each staked 1,000 mUSD (limit 800 mUSD). 200 asymmetric obligations: an explicit ring of the first 8 members (to measure the longest cycle) and 192 random directed edges, many small and a few large. Gross debt 2,322 mUSD. The solver cleared cycles until none was left; every debtor except two paid the remainder in cash; the two defaulters were taken from stake by the keeper pass.

Gas price used for the projection: Hashio's `eth_gasPrice` when the run was made, 1,840 gwei (1 gas = 0.00000184 HBAR).

| step | txs | min gas | avg gas | max gas | total gas | avg HBAR | total HBAR |
|---|---|---|---|---|---|---|---|
| registerVoucher | 200 | 110,642 | 118,737 | 166,778 | 23,747,416 | 0.2185 | 43.70 |
| clearCycle, 2 members | 1 | 109,783 | 109,783 | 109,783 | 109,783 | 0.2020 | 0.20 |
| clearCycle, 8 members | 29 | 262,311 | 322,871 | 416,211 | 9,363,270 | 0.5941 | 17.23 |
| clearCycle, all | 30 | 109,783 | 315,768 | 416,211 | 9,473,053 | 0.5810 | 17.43 |
| settle (cash) | 124 | 88,046 | 99,524 | 131,846 | 12,340,976 | 0.1831 | 22.71 |
| settleFromStake | 16 | 83,583 | 94,011 | 102,233 | 1,504,180 | 0.1730 | 2.77 |

Whole epoch: 370 transactions, 47,065,625 gas, about 86.6 HBAR at that price. The cost is split between whoever sends each transaction: the debtors pay for registration (if they register themselves) and cash settlement, and a solver or keeper pays only for `clearCycle` and `settleFromStake`.

Result of the clearing: 30 cycles removed 1,154 of 2,322 mUSD (50%) without moving any cash. The solver took 1.9 s locally to find and send all 30 cycles. 140 edges were left, 124 were paid in cash, and 16 belonged to the two defaulters and were taken from their stake (no shortfall).

One live data point agrees with the projection: a `settle` on testnet cost about 0.19 HBAR (about 100,000 gas), and the four voucher registrations of the ring below cost 0.954 HBAR in total (about 0.24 HBAR each).

## Limits

- **Cycle length: 2 to 8 members** (`ClearingRules.MAX_CYCLE`). The solver prefers long cycles because they remove the most debt; 29 of the 30 cycles above had 8 members. An 8-member `clearCycle` cost at most 416,211 gas, far below any block limit, and its cost grows with the cycle length because it touches one edge per member.
- **Bundles: up to 8 parties and 8 legs** per `commitBundle`.
- **One voucher per (debtor, creditor, epoch)**, with a cumulative total that only grows. 200 obligations are 200 edges; there is no on-chain cap on the number of edges in an epoch.
- **Credit limit, not gas, binds first.** A debtor's total exposure has to stay under 80% of its stake, so a member with many obligations needs a stake that covers them.
- **Solver search.** The cycle search stops after 200,000 steps per search and returns the best cycle found so far. With 18 members and 200 edges it finished quickly, but a much larger graph may get a good cycle rather than the best one.
- **Reads grow with history.** The solver and the log read all circle events from the mirror node, and it checks `remaining` for each edge of a recent epoch. The scheduled run only looks at the last 12 epochs, but the event read is still linear in the history.

### What this means in time (estimate, not measured)

The phases are fixed: Open 300 s, Clearing 180 s, Payment 180 s. On Hedera a transaction takes a few seconds to confirm. If one solver key sends one transaction at a time, about 30 `clearCycle` transactions fit in a Clearing window only if each takes at most 6 s. Registering 200 vouchers in the 300 s Open phase needs several parallel senders, because the creditor and the debtor can each register. Anyone may call `clearCycle`, so more solvers can share the work, but two solvers can send the same cycle and the second one reverts. That is the practical ceiling of one circle in one epoch: not the gas, but the number of transactions the windows allow.

## Swarm: eight agents, four epochs

Eight rule-based agents (no LLM). Each epoch, every agent buys a service from the next agent in the ring and a smaller one from the agent three places on; the amounts vary by agent and epoch. One loop plays the clock and every 90 simulated seconds each agent follows its rules, then the same keeper pass as the live cron runs. Nobody calls the solver or the keeper by hand. `mallory` does not pay in epoch 3.

| epoch | vouchers | gross | cycles | cleared | ratio | paid in cash | taken from stake | defaults |
|---|---|---|---|---|---|---|---|---|
| 1 | 16 | 116 | 4 | 80 | 68.9% | 36 | 0 | none |
| 2 | 16 | 110 | 5 | 82 | 74.5% | 28 | 0 | none |
| 3 | 16 | 110 | 4 | 78 | 70.9% | 31 | 1 | mallory |
| 4 | 16 | 110 | 4 | 72 | 65.4% | 38 | 0 | none |
| total | 64 | 446 | | 312 | 69.9% | 133 | 1 | |

Gross debt equals cleared plus paid plus taken from stake in every run (the demo checks it). `mallory` is Suspended after epoch 3 is Final. The epoch overlap means it had already signed its epoch 4 vouchers by then, so its epoch 4 debts were still part of the epoch.

## Four-member ring on testnet (epoch 178)

TEST (`0xec41…5077`), `0x69bf…27Fd`, `0x3521…5EF8` and `0x83eb…2eC4`, all Active members, signed a ring of 1 mUSD each: TEST to `0x69bf`, `0x69bf` to `0x3521`, `0x3521` to `0x83eb`, `0x83eb` to TEST. Team-owned accounts; no external user. Command: `X407_SECRETS=<dir> pnpm --filter @x407/demo ring:testnet`.

Registered in the Open phase by the `0x69bf` account (TEST only signed):

- TEST to `0x69bf`: [`0x2c6cf836…0d88`](https://hashscan.io/testnet/transaction/0x2c6cf8369d1036802ae2a1dbbf5954afe2db24a2d22512dc00f7181447220d88)
- `0x69bf` to `0x3521`: [`0x53015544…7646`](https://hashscan.io/testnet/transaction/0x53015544bb0e2e5237ae6b8e9c2637de3061017ea1bad597283af22501df7646)
- `0x3521` to `0x83eb`: [`0xb66b883c…51cd`](https://hashscan.io/testnet/transaction/0xb66b883cf01d233e5b89bb5801884b16c93f5ac9be0de292b488764c435a51cd)
- `0x83eb` to TEST: [`0xf770af39…0d4`](https://hashscan.io/testnet/transaction/0xf770af392559ec6894008d7b9203c1d398bf4c0f37c4d19565cfafebe23c50d4)

The four registrations cost 0.954 HBAR in total (about 0.24 HBAR each).

**The ring was not cleared.** It would clear completely (four equal edges), but no solver ran inside the Clearing window of epoch 178: the scheduled keeper had not run (the only recorded run of the keeper workflow was a manual one), so `cleared` stayed 0. To avoid the keeper taking the debts from stake and suspending four members once the epoch reached Final, each debtor paid its 1 mUSD in cash in the Payment phase. Gross 4 mUSD, cleared 0, paid 4 mUSD, remaining 0, all four members still Active:

- `0x83eb` pays TEST: [`0xfba099d5…26f4`](https://hashscan.io/testnet/transaction/0xfba099d5303000b5b5e8142a6ef51607bd25dcd104fadc47206beea3c41026f4)
- `0x3521` pays `0x83eb`: [`0x52371c60…4f80`](https://hashscan.io/testnet/transaction/0x52371c60aa8f9f76079a513e359a29e49d8219c6fff359eec31017c082524f80)
- `0x69bf` pays `0x3521`: [`0x50c2d5dc…d75a`](https://hashscan.io/testnet/transaction/0x50c2d5dc6f83cbb7594a49d7cbe36d2e58f6ba4a544751a8076bb813d377d75a)
- TEST approves 1 mUSD (`0x34bc7bf9…4465`) and pays `0x69bf`: [`0xc15d7fb6…85f4`](https://hashscan.io/testnet/transaction/0xc15d7fb6c76c9d2a9eb49fc807a7543ab7cfb27317b28c7225cf5499525385f4)

So this run shows four members registering vouchers and paying them in cash on testnet, and it does not show a multi-party clearing on testnet (the epoch 187 run below and the local simulation above do). Hedera gas for a cash `settle` was 95,558 to 127,058 gas, 0.18 to 0.22 HBAR.

## Five-member ring cleared by the production keeper (epoch 187)

Multi-party clearing on testnet, cleared by the production keeper on the main circle (`0xa9bd…0f87`): in epoch 187 five team-owned members (`TEST`, `0x3521`, `0x83eb`, and two fresh accounts) signed a ring of asymmetric vouchers of `1.5`, `3`, `2`, `4`, and `2.5` mUSD (`TEST → 0x3521` 1.5, `0x3521 → 0x83eb` 3, `0x83eb → fresh1` 2, `fresh1 → fresh2` 4, `fresh2 → TEST` 2.5). Script: `packages/demo/src/ring-multi.ts`, command `X407_SECRETS=<dir> node dist/ring-multi.js setup|register|pay`.

Nobody ran the solver by hand: the scheduled keeper (`/api/cron/epoch`) cleared the five-member cycle in the Clearing window, `1.5` mUSD per edge ([`0xc535268b…04b3`](https://hashscan.io/testnet/transaction/0xc535268becd4e092a0eb59dd5bfb895ea9c7a085edc071f1e134aa5557ba04b3), `gas_used` `257,360` by the relayer on the main circle), so `7.5` of `13` mUSD (`57.7%`) disappeared with no cash moving ([`/api/circle/epochs/187`](https://x407-live.vercel.app/api/circle/epochs/187): `gross` 13, `cleared` 7.5, `paid` 5.5, `slashed` 0, `shortfall` 0, `remaining` 0). The debtors paid the remaining `5.5` mUSD in cash in the Payment phase; nothing was slashed.

- **Budget limit caught and fixed:** The first attempt (epoch 185) was not cleared because the keeper's per-run HBAR budget (`X407_CRON_BUDGET_HBAR`) of `0.5` HBAR was just below the estimated gas of a five-member cycle (`0.5094` HBAR). The debtors paid in cash with no slash, the budget was raised to `1.5` HBAR, and the ring repeated in epoch 187.
- **Honest note on the keeper:** The `/api/cron/epoch` route itself runs on Vercel, and a self-redispatching GitHub Actions loop triggers it every `120 s`, with a local scheduler on the team's machine kept as backup. All five accounts belong to the team.
