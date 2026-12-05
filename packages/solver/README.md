# @x407/solver

Open solver and keeper for the x407 circle. Anyone can run it.

- Phase Clearing: reads the debt graph (VoucherRegistered events and `remaining`), picks the cycle (2 to 8 members) that removes the most debt, calls `clearCycle`, repeats until no cycle is left.
- Phase Final: calls `settleFromStake` for every edge that is still unpaid.

```bash
pnpm --filter @x407/solver build
X407_CIRCLE_ADDRESS=0x... X407_SOLVER_PRIVATE_KEY=0x... pnpm --filter @x407/solver start once   # or: start watch 30
```

Optional: `HEDERA_RPC_URL`; `X407_APP_URL` and `OPERATOR_TOKEN` to copy the events to the HCS audit log and the circle limits to ENS.
