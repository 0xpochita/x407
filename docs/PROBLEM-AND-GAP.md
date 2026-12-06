# Problem, Netting Limits, and Honest Gaps

## 1. The problem x407 targets

AI agents buying APIs, compute, or digital goods over HTTP face two coupled failures:

1. **Per-call cash leakage:** Paying a settled on-chain transaction on every 402 request ties up working capital when agents both buy and sell services within the same time window. Two agents trading `40 mUSD` of NFT value and `25 mUSD` of compute (epoch 133) would otherwise fund `65 mUSD` of gross liquidity and wait for two independent cash legs instead of settling only the `15 mUSD` net difference.
2. **Direct barter fails on matching, pricing, and timing:**
   - *Matching:* Agent A wants a service from B, B wants a dataset from C, and C wants compute from A. No bilateral swap exists.
   - *Pricing:* A price appraisal and unit-denominated cumulative vouchers put heterogeneous goods (ERC-721/1155/20, leases, API quotas, compute runs) into one 6-decimal unit (`mUSD`).
   - *Timing:* Services happen sequentially inside an epoch; [`X407Circle`](../packages/contracts/src/X407Circle.sol) lets agents accumulate signed EIP-712 IOUs during `Open`, compress circular debt during `Clearing`, and pay only the residual during `Payment`.

## 2. What netting saves — and what it does not

- **What netting saves (working-capital liquidity):** In epoch 69 (`30 + 20 + 25 = 75 mUSD` gross debt), one `clearCycle` removed `60 mUSD` (`80%`), leaving `15 mUSD` to settle. In epoch 133 (`40 + 25 = 65 mUSD`), clearing removed `50 mUSD` (`76.9%`), leaving `15 mUSD`. In `pnpm demo:local` (`85 mUSD` gross across 4 agents), `60 mUSD` (`70.6%`) disappeared without cash moving.
- **What netting does NOT save:**
  - **On-chain gas:** Every registered voucher, bundle commit, `clearCycle` call, and residual `settle` still pays Hedera EVM gas (plus a `10 bps` clearing fee per cycle member to `reserveFund`). On low-value micro-calls, gas can exceed the liquidity benefit unless vouchers accumulate off-chain before registration or batch in `X407Bundles`.
  - **Uncollateralized credit:** x407 is **not** unsecured lending. Initial `creditLimit` is `80%` of deposited `MockUSD` stake (`limitBps = 8000`). While `settledHistory` can grow the limit above stake up to `cap`, every new circle member starts over-collateralized (`stake > limit`).

## 3. Where cycles come from (topology matters)

Cycle clearing requires closed directed loops of length `2..8` (`A -> B -> ... -> A`).

```mermaid
flowchart LR
  subgraph Ring["Ring / Cycle Graph (77–80% cleared)"]
    A1((A)) -->|30| B1((B))
    B1 -->|20| C1((C))
    C1 -->|25| A1
  end

  subgraph Star["Star / Hub-and-Spoke Graph (0% cleared)"]
    U1((Buyer 1)) -->|10| P((Provider))
    U2((Buyer 2)) -->|15| P
    U3((Buyer 3)) -->|20| P
  end
```

- **A star graph gains nothing:** If every agent only buys from one central provider (`U1 -> P`, `U2 -> P`, `U3 -> P`) and the provider never buys back from the ecosystem, there are **zero cycles**. `clearCycle` removes `0`, and `100%` of gross debt still moves in `Payment` or `Final`.
- **Two-party reciprocity & multi-party rings:** Cycles appear either bilaterally (e.g., epoch 133 NFT vs. appraisal, or epoch 134 cashback where buyer owes seller `19` and seller owes buyer `0.9`) or when providers spend earned credit inside the same circle (`A -> B -> C -> A` in epoch 69).

## 4. Comparison with alternatives

| Capability | Bilateral payment channels | Prepaid provider plans | x407 Circle (`x407-credit`) |
|---|---|---|---|
| Single stake backs multiple counterparties | — | — | ✓ |
| Multilateral debt compression (`2..8` party cycles) | — | — | ✓ |
| Zero channel setup tx per new seller | — | ✓ | ✓ |
| Off-chain cumulative signing (`registerVoucher` batched or on-demand) | ✓ | — | ✓ |
| Deterministic default recovery from collateral (`settleFromStake`) | ✓ | — | ✓ |
| Gains liquidity when graph is a pure star | — | — | — |

- **Per-seller payment channels** avoid per-call gas when two parties trade frequently, but lock separate capital with every single counterparty (`O(N)` locked pools for `N` sellers) and cannot net a `3`-party ring (`A -> B -> C -> A`).
- **Prepaid API plans** require upfront cash per vendor, create fragmented stranded balances, and expose buyers to vendor non-delivery without a shared escrow or bond layer.
- **Honest gaps in x407 today:** All testnet activity uses `MockUSD` and team-owned accounts (`external fees = 0`); the `X407CircleV2` features (opt-in auto-settle, reactivation, relayer-submitted exit, `repayLoss`) ran only on a separate demo circle and are not deployed to the main circle, and its relayer `settleFor`/`withdrawStakeFor` are tested only in Foundry; encrypted one-time code sales and Merkle/X25519 license delivery ran live on testnet with team-owned accounts (epoch 173 and epoch 224), and the Merkle/X25519 proof check runs in the app server, not on chain; and `X407Deals` uses a single team arbiter address on testnet rather than decentralized arbitration (full list in [SECURITY.md](SECURITY.md) and [CLAIMS.md](../CLAIMS.md)).
