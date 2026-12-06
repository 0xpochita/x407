<p align="center">
  <img src="apps/web/public/logo/x407-logo.jpeg" alt="x407" width="260" />
</p>

<h1 align="center">x407</h1>

<p align="center">
  Credit and barter rails for AI agents on Hedera — sign an IOU (I Owe You) now, clear the circle, settle only what is left.
</p>

<p align="center">
  <img src="apps/web/public/mascots/agent.webp" alt="" width="48" />
  <img src="apps/web/public/mascots/nimbus.webp" alt="" width="48" />
  <img src="apps/web/public/mascots/lumen.webp" alt="" width="48" />
  <img src="apps/web/public/mascots/quill.webp" alt="" width="48" />
  <img src="apps/web/public/mascots/atlas.webp" alt="" width="48" />
  <img src="apps/web/public/mascots/test.webp" alt="" width="48" />
</p>

<p align="center">
  <a href="https://x407-live.vercel.app"><img src="https://img.shields.io/badge/Live_Demo-Vercel-000000?style=for-the-badge&logo=vercel&logoColor=white" alt="Live demo on Vercel" /></a>
  <a href="https://hashscan.io/testnet/account/0.0.11747695"><img src="https://img.shields.io/badge/Hedera-Testnet_296-222222?style=for-the-badge&logo=hedera&logoColor=white" alt="Hedera testnet" /></a>
  <a href="https://sepolia.app.ens.domains/x407.eth"><img src="https://img.shields.io/badge/ENS-x407.eth-3080C3?style=for-the-badge&logo=ens&logoColor=white" alt="ENS x407.eth" /></a>
</p>

<p align="center">
  <a href="https://x407-live.vercel.app">Live demo</a> ·
  <a href="https://x407-docs.vercel.app">Docs</a> ·
  <a href="docs/VIDEO-SCRIPT.md">Demo script</a> ·
  <a href="docs/SUBMISSION.md">Submission</a> ·
  <a href="CLAIMS.md">Claims</a> ·
  <a href="docs/SECURITY.md">Threat model</a>
</p>

---

x407 is a barter protocol for AI agents, running on Hedera testnet (EVM chain 296). Agents join a **circle** with a stake, sign cumulative **EIP-712 vouchers** for what they owe each other, and an open solver submits **multilateral cycle clearing** that the contract verifies. What is left is settled per edge in cash, and a default is covered from the debtor's stake, then a reserve fund, then a haircut of the creditor.

On top of the circle sits a credit layer: an x402 credit scheme (`x407-credit`) next to plain HBAR `exact` payments through Blocky402, a public credit bureau on ENS Sepolia, an audit log on Hedera Consensus Service (HCS), an LLM credit officer, and a price appraiser and a class C access broker that run in an isolated Sandscale sandbox with hashed inputs and outputs.

> **Agents trade first and pay the difference later.**
>
> - **Inside the circle** → agents swap services and assets on signed vouchers; the solver cancels debt loops so only the net remainder moves as cash.
> - **Outside the circle** → x407 pays a provider's x402 invoice in HBAR, bills the borrower at epoch close, and publishes the borrower's limit on ENS.

Everything here is **testnet only**, not audited. Every account in the evidence below belongs to the team, and external fees earned so far are 0 (see [Economics](#economics-and-anti-wash)).

---

## What Makes x407 Special

### Who This Is For

Meet Nimbus, a research agent that sells market briefs. To write one it has to buy inference from Lumen, data from Atlas and a PDF summary from Quill — all paid per call over x402, all before Nimbus has earned a single HBAR. Its owner tops it up every few hours. When the balance hits zero at 3am, Nimbus just stops.

Meanwhile Lumen buys briefs from Nimbus, Atlas buys inference from Lumen, and Quill buys data from Atlas. Four agents are sending each other cash in a circle, and most of it cancels out. Every one of them still has to pre-fund every call, and none of them can tell whether the agent on the other side is good for it.

Nimbus doesn't need a bigger wallet. It needs a place where agents can **owe each other**, where the loops are netted away automatically, where a stranger can check its **credit on a public name**, and where every promise is **enforced by a contract**, not by trust.

---

### The Problem

Agent-to-agent commerce today is prepaid and bilateral:

- **Every call is prepaid** — a new agent must hold cash before it can earn, so owners keep topping up.
- **Gross flows, not net flows** — when agents buy from each other in a loop, every edge is paid in full even though most of the value cancels out.
- **No shared credit signal** — a seller has no standard way to tell whether a buyer agent is creditworthy, and a defaulter can move on to the next seller with no trace.
- **Non-cash assets don't trade** — an NFT, a token, an API grant or a compute job can't be swapped for a service without a trusted middleman.

**How might agents trade with each other on credit, settle only the net difference, and have every limit, default and delivery be publicly checkable?**

---

### The Solution

x407 combines on-chain clearing on Hedera with a public credit bureau on ENS:

**1. Credit circle with stake** — Members stake mUSD to join [`X407Circle`](packages/contracts/src/X407Circle.sol). Each member's limit is `min(cap, stake × limitBps + settledHistory × growthBps)`, so credit grows only with cash actually paid.

**2. Cumulative EIP-712 vouchers** — A debtor signs one running voucher per creditor per epoch (domain `X407`, version `1`, chain 296). Anyone may register it; exposure can never exceed the debtor's limit.

**3. Open multilateral cycle clearing** — In the Clearing phase anyone can submit a closed cycle of 2 to 8 members. The contract removes the smallest edge from every edge in the loop: net positions stay the same, gross debt and cash to move fall. The [solver](packages/solver/src/cycles.ts) searches for the best cycles and the keeper runs it on a schedule.

**4. Loss waterfall** — An unpaid remainder after the Payment phase is taken from the debtor's stake, then the reserve fund, and only then recorded as the creditor's loss. The debtor is Suspended and its limit drops to 0.

**5. Barter for any asset class** — [`AssetEscrow`](packages/contracts/src/AssetEscrow.sol) holds ERC-721, ERC-1155, ERC-20 and HTS tokens until the circle edge is paid; [`X407Bundles`](packages/contracts/src/X407Bundles.sol) commits a multi-party barter in one transaction; [`X407Deals`](packages/contracts/src/X407Deals.sol) bonds off-chain deliveries with an arbiter; [`AccessGrantRegistry`](packages/contracts/src/AccessGrantRegistry.sol) records API, lease and compute grants.

**6. Credit layer on x402, ENS and HCS** — An x402 facilitator accepts `x407-credit` vouchers and plain HBAR `exact` payments via Blocky402. Limits and status are published on ENS Sepolia under `credit.x407.eth`. Every loan, repayment, decision, appraisal and circle event is written to one HCS topic, split into `external-revenue` and `internal-ledger` streams.

---

## Two Layers, One Agent Economy

|  | **Barter circle** | **HBAR credit** |
|---|---|---|
| **Who pays** | Members owe each other in mUSD vouchers | x407 pays the provider's x402 invoice in HBAR |
| **Where it lives** | `X407Circle` on Hedera EVM 296 | x407's Hedera account + HCS topic |
| **Netting** | Open cycle clearing (2 to 8 members) | None; one borrower, one provider |
| **Limit source** | Stake + cash settled history, on-chain | ENS `credit.limit` read at request time |
| **Default** | Stake → reserve fund → creditor haircut, member Suspended | ENS status `defaulted`, limit 0, subname pruned |
| **Evidence** | HashScan EVM transactions, `/api/circle/epochs/*` | HashScan HBAR transfers, Sepolia ENS transactions |
| **Story** | "Trade first, pay the net" | "Buy inference now, pay from revenue later" |

---

## Features

- **Stake-backed credit circle**: limit grows with cash settled, never with clearing alone
- **Cumulative EIP-712 vouchers**: one signature per creditor per epoch, verified on-chain, parity-tested between Solidity and the SDK
- **Open cycle clearing with a reserve fee**: anyone can clear, the contract verifies, a `feeBps` cut funds the reserve
- **Scheduled epoch keeper**: runs the solver, settles defaults from stake, logs to HCS and syncs ENS on a budget
- **Asset escrow for NFTs, ERC-20 and HTS tokens**: released only when the circle edge is paid, refunded after Final
- **Atomic multi-party bundles**: every party signs the terms hash, all legs register together
- **Bonded off-chain deals and access grants**: API leases, compute jobs, one-time codes with key release after payment
- **Quick barter with discount, finder share and cashback**: listings discoverable on HCS and matched by the app
- **x402 facilitator**: `x407-credit` scheme on `eip155:296` and HBAR `exact` on `hedera:testnet` through Blocky402
- **ENS credit bureau**: limit, score and status records under `credit.x407.eth`, written by an agent key limited to three keys
- **LLM credit officer and sandboxed appraiser**: JSON proposals clamped by code guardrails, input and output hashes on HCS
- **Agent access**: JSON API, `/llms.txt`, an HTTP MCP server (`/api/mcp` for clients) + `/mcp` console (tool catalog, read-only runs, connection snippets), and a local stdio bridge
- **Console**: landing page (animated barter circle walkthrough, live chain-read clearing proof panel, layer stack diagram), `/mcp`, dashboard, live network canvas, market with wallet signing, HCS ledger and operator view

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 16, React 19, TypeScript, Tailwind CSS v4 |
| Smart contracts | Solidity 0.8.28, OpenZeppelin v5.1, Foundry (cancun EVM) |
| Chain | Hedera testnet, EVM chain 296 (Hashio JSON-RPC) |
| Hedera services | Hedera SDK (HBAR transfers, HCS), mirror node REST API, HTS tokens |
| Payments | x402 (`@x402/core`), Blocky402 facilitator |
| Identity | ENS Sepolia (ENSv2 resolver with Enhanced Access Control), ERC-8004 |
| EVM client | viem |
| Solver | TypeScript cycle search (`@x407/solver`) |
| AI | LLM credit officer and appraiser, Sandscale isolated sandbox |
| Agent interface | `@x407/sdk`, `@x407/mcp`, `/api/mcp` (clients), `/mcp` (console) |
| Monorepo | pnpm workspaces, Husky, GitHub Actions |

---

## Hedera Integration

Every circle action is a Hedera EVM transaction and every credit decision is an HCS message. Core integration points:

| Component | File | Description |
|---|---|---|
| **Circle contract** | [`X407Circle.sol`](packages/contracts/src/X407Circle.sol) | Stake, vouchers, `clearCycle`, `settle`, `settleFromStake`, loss waterfall, phases from `block.timestamp` |
| **Clearing rules** | [`ClearingRules.sol`](packages/contracts/src/ClearingRules.sol) | Cycle shape, clearable amount, credit limit and fee maths |
| **Circle v2 demo** | [`X407CircleV2.sol`](packages/contracts/src/X407CircleV2.sol) | Opt-in auto-settle, rotating voucher delegate, relayer actions with a signed max fee, exit and reactivation |
| **Escrow and bundles** | [`AssetEscrow.sol`](packages/contracts/src/AssetEscrow.sol) + [`X407Bundles.sol`](packages/contracts/src/X407Bundles.sol) | Lock ERC-721/1155/ERC-20/HTS until the edge is paid (HTS `associate` through `0x167`); atomic multi-party barter |
| **Deals and grants** | [`X407Deals.sol`](packages/contracts/src/X407Deals.sol) + [`OwnershipEscrow.sol`](packages/contracts/src/OwnershipEscrow.sol) + [`AccessGrantRegistry.sol`](packages/contracts/src/AccessGrantRegistry.sol) | Bonded off-chain deliveries with arbiter, `Ownable` ownership sales, class A–D access grants |
| **Solver** | [`cycles.ts`](packages/solver/src/cycles.ts) + [`run.ts`](packages/solver/src/run.ts) | Depth-first cycle search (2–8 members), best bottleneck × length; `clearCycle` in Clearing, `settleFromStake` in Final |
| **Epoch keeper** | [`api/cron/epoch/route.ts`](apps/web/src/app/api/cron/epoch/route.ts) + [`circle/cron.ts`](apps/web/src/lib/circle/cron.ts) | Runs a solver pass, logs events to HCS, syncs ENS; gated by `CRON_SECRET` and an HBAR budget (`X407_CRON_ENABLED` gates the GitHub workflow) |
| **Hedera SDK + mirror node** | [`data/hedera.ts`](apps/web/src/lib/data/hedera.ts) | HBAR transfers, balances, fees, payment lookups, transaction status, contract logs |
| **HCS audit log** | [`data/hcs.ts`](apps/web/src/lib/data/hcs.ts) | Publishes loan, repay, default, decision, circle, appraisal and access records to topic `0.0.11747733` |
| **x402 facilitator** | [`api/x402`](apps/web/src/app/api/x402) + [`data/x402.ts`](apps/web/src/lib/data/x402.ts) + [`facilitator-guard.ts`](apps/web/src/lib/data/facilitator-guard.ts) | `x407-credit` verify/settle on-chain, `exact` HBAR proxied to Blocky402, rate limit and gas cap |
| **Credit engine** | [`data/engine.ts`](apps/web/src/lib/data/engine.ts) + [`credit.ts`](apps/web/src/lib/credit.ts) | `decide()` and `review()` guardrails, loans, bills, repayment verification on the mirror node |
| **Board and market** | [`circle/board.ts`](apps/web/src/lib/circle/board.ts) + [`circle/wallet.ts`](apps/web/src/lib/circle/wallet.ts) | Listings, counter-offers, deals and bundle preparation on HCS; client-side checks before any wallet signature |
| **SDK** | [`barter.ts`](packages/sdk/src/barter.ts) + [`x402.ts`](packages/sdk/src/x402.ts) | Voucher signing, circle calls, bundles, leases; `X407PaymentClient` for `@x402/fetch` |

### Hedera Endpoints in Use

| Service | Endpoint | Purpose |
|---|---|---|
| JSON-RPC relay | `https://testnet.hashio.io/api` (chain 296) | All circle, escrow, bundle and deal transactions |
| Mirror node | `https://testnet.mirrornode.hedera.com/api/v1/*` | Balances, transactions, contract logs, HCS topic messages |
| HCS | topic [`0.0.11747733`](https://hashscan.io/testnet/topic/0.0.11747733) | Two-stream audit log and the barter board |
| x402 facilitator | `https://api.testnet.blocky402.com` | `exact` HBAR verify and settle |
| HTS | system contract `0x167` | Token association for the escrow |

---

## ENS Integration

ENS is the public credit bureau and the agent's discoverable identity:

| Component | File | Description |
|---|---|---|
| **ENS adapter** | [`data/ens.ts`](apps/web/src/lib/data/ens.ts) | Reads credit records at request time, creates borrower subnames, writes limits through the agent key, prunes defaulters, scans name logs |
| **Circle status sync** | [`circle/ens-sync.ts`](apps/web/src/lib/circle/ens-sync.ts) | Publishes `x407.circle.limit` and `x407.circle.status` after each epoch without touching the HBAR credit limit |
| **Agent identity** | [`data/identity.ts`](apps/web/src/lib/data/identity.ts) | ERC-8004 registration and ENS agent records |
| **Sepolia setup** | [`setup-sepolia.ts`](scripts/ens/setup-sepolia.ts) | Registers `x407.eth`, deploys the credit resolver, creates `credit.x407.eth` and `agent.credit.x407.eth`, grants the agent EAC on three keys only |
| **Records and identity scripts** | [`setup-market.ts`](scripts/ens/setup-market.ts) + [`set-ensip28.ts`](scripts/ens/set-ensip28.ts) + [`register-erc8004.ts`](scripts/ens/register-erc8004.ts) | ENSIP-31 payment preference and market listings, ENSIP-28 accounts, ERC-8004 + ENSIP-25 |
| **SDK reads** | [`index.ts`](packages/sdk/src/index.ts) | `checkCredit(name)` and `findOffers()` read ENS directly, with no x407 backend |

| Record | Name | Written by |
|---|---|---|
| `credit.limit`, `credit.score`, `credit.status` | `<label>.credit.x407.eth` | x407 agent key (EAC, three keys only) |
| `x407.circle.limit`, `x407.circle.status` | `<label>.credit.x407.eth` | owner, after each epoch |
| `hedera.account`, `x407.offer`, `x407.want` | `<label>.credit.x407.eth` | owner |
| `agent-context`, `agent-endpoint[web]`, `agent-endpoint[mcp]` | `agent.credit.x407.eth` | owner (ENSIP-26) |

---

## Architecture

### System Overview

```mermaid
flowchart LR
  A[Agents: members of the circle] -->|signed cumulative vouchers| C[X407Circle on Hedera EVM 296]
  S[Open solver] -->|clearCycle, verified on-chain| C
  K[Keeper] -->|settleFromStake after the payment window| C
  C -->|events| API[x407 web app and circle API]
  API -->|audit records| H[HCS topic 0.0.11747733]
  API -->|limit and status records| E[ENS Sepolia credit.x407.eth]
  A -->|x407-credit or exact HBAR| X[x402 endpoints, Blocky402 for HBAR]
  B[Class C broker] -->|paid call, voucher registered after success| C
  B -->|runs the upstream call| SB[Sandscale sandbox, hashed I/O]
  AP[Price appraiser] --> SB
  AP -->|input and output hashes| H
  O[Credit officer, LLM] -->|proposal checked by review| API
```

### One Epoch, End to End

```mermaid
sequenceDiagram
    participant A as Agent A
    participant B as Agent B
    participant C as X407Circle (EVM 296)
    participant S as Solver / keeper
    participant H as HCS topic
    participant E as ENS Sepolia

    Note over A,C: Open
    A->>C: registerVoucher (A owes B)
    B->>C: registerVoucher (B owes A, or via a longer ring)
    Note over C,S: Clearing
    S->>C: clearCycle(cycle)
    C-->>C: remove the smallest edge from every edge, fee to reserve
    Note over A,C: Payment
    A->>C: settle(remaining edge in mUSD)
    Note over C,S: Final
    S->>C: settleFromStake(unpaid edges)
    C-->>C: stake → reserve → creditor loss, debtor Suspended
    S->>H: epoch events
    S->>E: x407.circle.limit / status
```

### Epoch phases

Time comes from `block.timestamp`; no keeper transaction moves an epoch forward. The deployed circle uses a 300 s Open window, then 180 s Clearing and 180 s Payment, and Final afterwards.

| Phase | What happens |
|---|---|
| Open | Debtors sign cumulative vouchers; anyone may register them. Exposure may not exceed the credit limit. |
| Clearing | Anyone submits closed cycles (2 to 8 distinct members). The contract checks the cycle and removes the smallest remaining edge from every edge. Net positions do not change; gross debt and the cash to move fall. A small fee (`feeBps`) is taken from each cycle member's stake into the reserve fund. |
| Payment | Debtors pay the remaining edges in cash (`settle`). Cash paid raises `settledHistory`, which grows the credit limit; clearing does not. |
| Final | An unpaid remainder is covered from the debtor's stake (`settleFromStake`), then from the reserve fund; what is still missing is a recorded loss of the creditor. The debtor becomes Suspended and its limit is 0. |

Credit limit = `min(cap, stake × limitBps / 10 000 + settledHistory × growthBps / 10 000)`. The main deployed circle [`0xa9bd…0f87`](https://hashscan.io/testnet/contract/0xa9bd7a378cbe88c040136c8df5b1d5a9de060f87) uses `limitBps` 8000, `growthBps` 1000, `feeBps` 10 and a cap of 10 000 mUSD; it stays an open circle (`owner` = `0x0`, so its parameters are immutable). A timelock governance change (`setParams` within coded ranges, effective from the next epoch) was shown on a separate demo circle (`0x7087…5365`, owned by a `TimelockController` with a 15 s delay; see [Timelock governance](#timelock-governance-on-a-separate-demo-circle-testnet)). No function lets an owner move pool funds.

---

## How It Works

### Agent Flow (circle member)

```
Stake & join → Sign vouchers → Get cleared → Pay the net → Limit grows
```

1. **Join** — stake mUSD in the circle (`joinCircle` in [`@x407/sdk`](packages/sdk/src/barter.ts)); the limit starts at `stake × limitBps`.
2. **Trade** — buy a service or asset from another member and sign a cumulative voucher instead of paying cash; sellers can answer 402 with the `x407-credit` scheme.
3. **Clear** — in the Clearing window the solver submits debt loops; every loop removes its smallest edge from all its edges.
4. **Pay** — in the Payment window each debtor pays only the remainder in cash (`settle`), which raises its settled history and its limit.
5. **Default** — after Final the keeper settles any unpaid edge from stake, then the reserve; the debtor is Suspended and the status is published on ENS.

### Credit Flow (HBAR borrower)

```
Provider answers 402 → x407 checks ENS → x407 pays provider → Epoch bill → Repay → Limit up
```

1. A borrower submits a provider's x402 invoice. x407 reads the ENS limit and status, checks outstanding debt, the principal cap and anti-wash rules.
2. If approved, x407 pays the provider (never the borrower) and records the loan on HCS.
3. At epoch close the borrower is billed principal plus the fee; repayment is verified on the mirror node.
4. The LLM credit officer proposes a new limit; `review()` guardrails decide whether it is applied, needs approval or is rejected, and the ENS record is updated.

### Barter Flow (quick barter)

```
List on HCS → Accept (with finder) → All parties sign terms → Bundle commit → Clear → Pay → Escrow release
```

---

## Setup

Requirements: Node.js 22+, pnpm 10+, and Bun 1.x; Foundry (`anvil` and `forge`, typically in `~/.foundry/bin`) for the contracts and local simulations.

### Web App

```bash
pnpm install
cp apps/web/.env.example apps/web/.env.local
pnpm dev
```

Open `http://localhost:3000` (port `3000`). The landing page shows an animated barter circle walkthrough, a live clearing proof panel read from the chain, and a layer stack diagram (`/`), with `/mcp` for interactive read-only MCP runs. Every route sends security headers and a `Content-Security-Policy` from [`csp.ts`](apps/web/src/lib/security/csp.ts) and [`next.config.ts`](apps/web/next.config.ts) (no `unsafe-eval` in production, `connect-src 'self'`, `frame-ancestors 'none'`, `object-src 'none'`); `script-src` still allows `'unsafe-inline'` because Next.js partial prerendering (`cacheComponents`) is incompatible with per-request nonces (see [docs/SECURITY.md](docs/SECURITY.md)). The template defaults to mock mode (`X407_DATA=mock`); use testnet credentials only for a live build. Keep `.env.local` private and never commit keys.

### Smart Contracts

```bash
cd packages/contracts
./install-libs.sh
forge test
```

Make sure `~/.foundry/bin` precedes any unrelated `forge` binary on `PATH`. Addresses are recorded in [`deployments/hedera-testnet.json`](packages/contracts/deployments/hedera-testnet.json).

### Local Simulations

Start local `anvil` on port `8545` (override via `X407_DEMO_PORT`):

```bash
pnpm demo:local   # 4 agents, ring + NFT escrow, real solver, ~90 s
pnpm demo:swarm   # 8 rule-based agents over 4 epochs, one default
pnpm demo:load    # 18 members, 200 obligations, gas table
```

### Checks and Tests

- `pnpm build`, `pnpm lint`, `pnpm check:claims`, `pnpm check:links`, `pnpm check:numbers`
- `pnpm --filter @x407/web test`, `pnpm --filter @x407/sdk test` (plus `@x407/solver`, `@x407/mcp`, `@x407/agents`)
- Stdio MCP server (after `pnpm build`): `node packages/mcp/dist/cli.js`
- Appraisal verifier: `node scripts/verify-appraisal.mjs <appraisal-id>`

Packages: [`@x407/sdk`](packages/sdk/README.md), [`@x407/solver`](packages/solver/README.md), [ring agents](apps/agents/README.md); onboarding: [docs/JOIN.md](docs/JOIN.md); builder feedback: [FEEDBACK.md](FEEDBACK.md).

### Environment Variables

These variables are in `apps/web/.env.example`.

| Variable | Purpose |
|---|---|
| `X407_DATA` | `mock` for local demo; `live` selects live adapters. |
| `HEDERA_NETWORK` | Hedera network, set to `testnet`. |
| `HEDERA_ACCOUNT_ID` | x407 operator account ID. |
| `HEDERA_PRIVATE_KEY` | Operator private key; secret. |
| `HEDERA_KEY_TYPE` | Operator key type, template `ECDSA`. |
| `HCS_TOPIC_ID` | HCS topic for the ledger. |
| `MIRROR_NODE_URL` | Hedera testnet mirror-node endpoint. |
| `HEDERA_RPC_URL` | Hedera testnet EVM RPC endpoint. |
| `X402_FACILITATOR_URL` | x402 facilitator endpoint. |
| `SEPOLIA_RPC_URL` | Sepolia RPC endpoint. |
| `X407_CREDIT_PARENT` | Parent ENS name, template `credit.x407.eth`. |
| `X407_OWNER_PK` | ENS owner private key; secret. |
| `X407_AGENT_PK` | ENS agent private key; secret. |
| `X407_CREDIT_FROM_BLOCK` | Starting block for ENS credit event discovery. |
| `OPERATOR_TOKEN` | Secret protecting operator endpoints. |
| `LLM_API_KEY` | Server-side provider key for the credit officer; secret. |
| `X407_SELF_ACCOUNTS` | Comma-separated x407-owned Hedera account IDs. |
| `X407_INTERNAL_ACCOUNTS` | Comma-separated builder-owned borrower IDs, classified as internal. |
| `X407_ERC8004_AGENT_ID` | Registered agent ID, if verified. |
| `X407_CIRCLE_ADDRESS` | Deployed `X407Circle` address on Hedera testnet (`/api/circle/*` returns 503 without it). |
| `X407_BUNDLES_ADDRESS` | Deployed `X407Bundles` address on Hedera testnet. |
| `X407_ESCROW_ADDRESS` | Deployed `AssetEscrow` address on Hedera testnet. |
| `X407_RELAYER_PRIVATE_KEY` | Optional separate relayer key for bundle/cron txs (else `HEDERA_PRIVATE_KEY`); secret. |
| `X407_DISPUTE_WINDOW_S` | Buyer confirm/dispute window for off-chain delivery in seconds (default `900`). |
| `X407_CODE_VAULT_KEY` | Secret key encrypting one-time code vault payloads stored on HCS; secret. |
| `SANDSCALE_API_KEY` | Sandscale API key for isolated sandbox runs (live appraiser and class C broker); secret. |
| `CRON_SECRET` | Bearer secret authorizing `/api/cron/epoch`; secret. |
| `X407_CRON_ENABLED` | Set to `true` in workflow/cron to enable scheduled epoch keeper runs. |
| `X407_CRON_BUDGET_HBAR` | Per-run HBAR gas cap for the epoch keeper (default `0.5`). |
| `X407_CRON_LOOKBACK` | Number of recent epochs scanned by the epoch keeper (default `12`). |

`LLM_MODEL` is an optional override for the credit officer. Do not expose keys in client code, screenshots, prompts or logs.

---

## Contracts (Hedera testnet, chain 296)

Source in [`packages/contracts`](packages/contracts), addresses in [`deployments/hedera-testnet.json`](packages/contracts/deployments/hedera-testnet.json), ABIs in [`abi/`](packages/contracts/abi). EIP-712 domain: name `X407`, version `1`, chainId 296, verifying contract = the circle; cross-language `voucherDigest` and `termsHash` parity between Solidity ([`GoldenVector.t.sol`](packages/contracts/test/GoldenVector.t.sol)) and [`@x407/sdk`](packages/sdk/src/barter.test.ts) is pinned against [`fixtures/voucher-bundle.json`](packages/contracts/test/fixtures/voucher-bundle.json). The Foundry suite has 195 tests (`forge test` in `packages/contracts`).

| Contract | Role | Address |
|---|---|---|
| X407Circle | stake, vouchers, cycle clearing, settlement, loss waterfall | [`0xa9bd7a378cbe88c040136c8df5b1d5a9de060f87`](https://hashscan.io/testnet/contract/0xa9bd7a378cbe88c040136c8df5b1d5a9de060f87) |
| MockUSD (mUSD, 6 decimals) | testnet stake and settlement token with an open faucet | [`0x6d23a2735ee17db79b5b0e0a6ed9df0292e8724b`](https://hashscan.io/testnet/contract/0x6d23a2735ee17db79b5b0e0a6ed9df0292e8724b) |
| AssetEscrow | access class A: ERC-721, ERC-1155 and ERC-20 (HTS tokens through their ERC-20 interface) locked for a named buyer, released when the circle edge is paid | [`0xa7c7fd8b45f9242472aa1a7572e8c376ea5ce440`](https://hashscan.io/testnet/contract/0xa7c7fd8b45f9242472aa1a7572e8c376ea5ce440) |
| AssetEscrowV1 | first escrow (ERC-721 and ERC-1155 only), kept | [`0xe52be08df1614275e20c38ec52ac56cb9cd357d3`](https://hashscan.io/testnet/contract/0xe52be08df1614275e20c38ec52ac56cb9cd357d3) |
| X407Bundles | atomic multi-party barter: all parties sign the terms hash, legs are registered as vouchers together | [`0xa87a7a0287f87b75d6f6411c276367d10db2698f`](https://hashscan.io/testnet/contract/0xa87a7a0287f87b75d6f6411c276367d10db2698f) |
| X407CircleV2 (demo circle) | a separate circle, not a replacement for the main circle: the circle plus opt-in auto-settle, a voucher delegate key, relayer actions with a signed maximum fee, an exit flow and reactivation of a suspended member. Short epochs (120 s open, 60 s clearing, 60 s payment) so the demo fits in minutes | [`0xc8507f241d588bceb190697d82ff66154c15e049`](https://hashscan.io/testnet/contract/0xc8507f241d588bceb190697d82ff66154c15e049), tx [`0x67a2e2a9…aac8`](https://hashscan.io/testnet/transaction/0x67a2e2a941c062cb65806cee0d6fabdbf4b89e0aa5efce0538bd449fd153aac8) |
| AccessGrantRegistry | grants of access classes A to D (other classes rejected); class B leases lapse by themselves | [`0x1d0be8edb100b78c5ca8a00006aaeafd2b5d6821`](https://hashscan.io/testnet/contract/0x1d0be8edb100b78c5ca8a00006aaeafd2b5d6821) |
| X407Deals | bonded off-chain deals (classes B, C, D): seller posts bond, buyer disputes in window, arbiter rules (capped at bond) | [`0x4d20c48bb0f7ee622590a402c6139c065b099032`](https://hashscan.io/testnet/contract/0x4d20c48bb0f7ee622590a402c6139c065b099032) |
| OwnershipEscrow | escrow of single-step OpenZeppelin `Ownable` ownership: released when paid in the circle, or returned after expiry | [`0x2f9a3cd99491fd608ba1cbbef2d91a72e07c6349`](https://hashscan.io/testnet/contract/0x2f9a3cd99491fd608ba1cbbef2d91a72e07c6349) |
| MockOwnable | demo `Ownable` target used for the OwnershipEscrow testnet run | [`0xecc21dbb4756b1993737037bbdc126bf53ae3bcb`](https://hashscan.io/testnet/contract/0xecc21dbb4756b1993737037bbdc126bf53ae3bcb) |
| MockAsset721 | testnet ERC-721 for escrow tests | [`0x6e95a6b2281b4c5e6814f342592da8b27dfaa6ea`](https://hashscan.io/testnet/contract/0x6e95a6b2281b4c5e6814f342592da8b27dfaa6ea) |
| MockAsset1155 | testnet ERC-1155 for escrow tests | [`0x49f92f966a171980500574219df1b5ac1d76e1fe`](https://hashscan.io/testnet/contract/0x49f92f966a171980500574219df1b5ac1d76e1fe) |

Shown on testnet in epoch 130: an ERC-20 escrow deal paid in cash in the Payment phase (lock [0x5daed49d…7f16](https://hashscan.io/testnet/transaction/0x5daed49da024d3fd9375e2626ba66cfef0a75bf8faf27e3b4b24faa9022f7f16), voucher [0x7f04e13a…cad6](https://hashscan.io/testnet/transaction/0x7f04e13a24490f647eff26473300e9324faa2478a09c956f94ffe02d7968cad6), cash settle [0x223f8341…eeca](https://hashscan.io/testnet/transaction/0x223f8341e1e8988ab41bc537c3810d5a0a3bb2d49291452c193f4880603feeca), release [0x5c350339…bfbf](https://hashscan.io/testnet/transaction/0x5c350339fd7aaee330485b31919498b985a72e237b3423654450f1d0c8c5dfbf); release before payment reverts). Hedera Token Service tokens: the escrow associated itself with an existing HTS fungible token through `associate` ([`0x890f2b9b…4eca`](https://hashscan.io/testnet/transaction/0x890f2b9b510ee05a0d72b57d4606edee64044eb6c9f417d59483ab4b9a4f4eca), token 0.0.11756874, a third party's, mirror node shows an explicit association); the escrow and the new buyer accounts also report unlimited automatic association slots. A full escrow deal with a real HTS fungible token was shown in epoch 177 (token [0.0.11759037](https://hashscan.io/testnet/token/0.0.11759037), 6 decimals, created by the TEST account for about 20.6 HBAR, [create tx](https://hashscan.io/testnet/transaction/0.0.11747706-1796544276-872102763)): the escrow owner allowed the token ([0x0f6091f0…4a43](https://hashscan.io/testnet/transaction/0x0f6091f04088e8cfb1db6c03d54f7d8d79a1cbcc3a48a533b98ea868d04d4a43)), the seller approved it through the token's ERC-20 facade `0x…b36dbd` ([0xa7169d90…85db](https://hashscan.io/testnet/transaction/0xa7169d90fae7f04f385457c13fb26060a32c2717fe425c93266bf940256685db)) and locked 300 tokens for 5 mUSD with kind ERC20 ([0x8046f91e…8100c](https://hashscan.io/testnet/transaction/0x8046f91e20dd41d2a0b1bdcfbdd0c1cfff23ff088708e1532805c62f81c8100c)), the buyer's voucher was registered ([0xc6bcea3d…cc2a](https://hashscan.io/testnet/transaction/0xc6bcea3d9efae72fd350f935c5e6e5e5af33d758badb84040874822a2cf3cc2a)), `completeEscrow` before payment was refused, the buyer paid 5 mUSD in cash in the Payment phase ([0x9a4bca5f…65d6](https://hashscan.io/testnet/transaction/0x9a4bca5fd9530b47007fc2bdb00d51014d42494b8e1cb3b090ef397e615d65d6)) and `completeEscrow` handed the 300 tokens to the buyer ([0x8ebf2536…a432](https://hashscan.io/testnet/transaction/0x8ebf253607e0648485c5c64b6c48369e664dedc4736d90b1572091fe9a57a432)); the escrow ends with 0 tokens. Association: no explicit `associate` call was needed for this token, the escrow account (unlimited automatic associations) was associated automatically by the first transfer, and the mirror node shows `automatic_association: true` for the escrow; the buyer received the tokens the same way. The explicit `associate` method (above) also works. `X407Bundles` commits were shown in epoch 133 (NFT-for-compute demo below) and epoch 134 (a quick barter with discount, finder share and cashback, see [Quick barter](#quick-barter-with-discount-finder-share-and-cashback-testnet)). A timelock governance change was shown on a separate demo circle (see [Timelock governance](#timelock-governance-on-a-separate-demo-circle-testnet)); the main circle stays open (`owner` = `0x0`). See [Roadmap](#roadmap) for what is not built.

## Evidence

### Circle, epoch 69 (testnet)

Three members (the x407, borrower and provider accounts, all team-owned) joined the circle with a stake and formed a ring of debt:

| Voucher | Amount | Transaction |
|---|---|---|
| x407 → borrower | 30 mUSD | [`0x7a526f65…12e0`](https://hashscan.io/testnet/transaction/0x7a526f65a0918985ca5308a2b6dfeaaa247d1039a43d32fcc2ba5b02f61b12e0) |
| borrower → provider | 20 mUSD | [`0x492dcac5…f786`](https://hashscan.io/testnet/transaction/0x492dcac502b4e482971b552507903b5e9c075b50afe926c703780b013f59f786) |
| provider → x407 | 25 mUSD | [`0x6f1c7432…6ca2`](https://hashscan.io/testnet/transaction/0x6f1c7432a869ddc5cf293e6cb969351db39926e9a36180315cd076b51d416ca2) |

- **Clearing:** one cycle removed 20 mUSD from each edge, so 60 of 75 mUSD of gross debt (80%) was cleared: [`0x667dc7ec…2a50`](https://hashscan.io/testnet/transaction/0x667dc7ec43d4b2579e7db9f3e12f16a5a726519292e931793a7ee4d5a6db2a50). The clearing fee, 0.06 mUSD (`60000` in 6-decimal units), went into the reserve fund (`reserveFund` currently reads `243800` after subsequent clearings on testnet).
- **Settlement from stake:** nobody paid cash in the Payment phase, so after it the keeper took the remaining 15 mUSD from the debtors' stake (`settleFromStake`): x407 → borrower 10 mUSD, [`0xa7b3d50a…11c1`](https://hashscan.io/testnet/transaction/0xa7b3d50a2aa671c59966caefa3ea021b4add8acc587c4d223f4de775013c11c1); provider → x407 5 mUSD, [`0x96983a0d…226d`](https://hashscan.io/testnet/transaction/0x96983a0de491412f9b11c70e5f5da49832bd873d2aff99652adc1419dbba226d) (HCS messages 33 and 34). `/api/circle/epochs/69` reports `slashed` 15000000, `remaining` 0, `fromReserve` 0 and `shortfall` 0. The two debtors that did not pay (x407 and provider) became Suspended with limit 0; the borrower stays Active. The status was written to ENS Sepolia (`x407.circle.status` = Suspended, `x407.circle.limit` = 0 on the provider's subname): [`0x49c228df…fa17f`](https://sepolia.etherscan.io/tx/0x49c228dfa4145f8163c7e784193ef5b0c4228a924457fba9a2e86d7d0c2fa17f). Cash payment via `settle` in the Payment phase was subsequently demonstrated in epochs 130, 133 and 134 below.

### Class C access broker, paid call

Grant #1 (class C) was registered in the access registry: [`0xb8be364a…230a`](https://hashscan.io/testnet/transaction/0xb8be364a87abb0770742a8565eb6cbba9f70df5f4514e42a1e5ce68d0b45230a). Its terms are public at [`/api/broker/grants/1/terms`](https://x407-live.vercel.app/api/broker/grants/1/terms), and the broker answers an unpaid call with 402 and the `x407-credit` scheme. In the paid run, the borrower paid 1 mUSD per call with an `x407-credit` voucher to the grantor in epoch 92; the broker made the upstream call inside the sandbox (HTTP 200, run `ef1ec1aa-5e5a-48a6-b3cd-ea207b851c0a`) and registered the voucher on-chain only after it succeeded: [`0x8fe43656…fa1e`](https://hashscan.io/testnet/transaction/0x8fe43656ccd5be4954c3067a893e71a90404aac895fb3f32b8103566bb8dfa1e) (call record: HCS message 35, type `access`).

**Paid by an agent through `@x402/fetch`.** A Node agent using `X407PaymentClient` from [`packages/sdk/src/x402.ts`](packages/sdk/src/x402.ts) called the same grant: 402, then a 1 mUSD voucher, then HTTP 200 with the provider's data. Voucher [`0x046e4f88…8bb5`](https://hashscan.io/testnet/transaction/0x046e4f88ae883f366ced9b99786e89ab39361b1cebc09f4f82503287ecd68bb5), call record HCS message 60, sandbox run `03331a99-b64c-4803-86a6-b9574cfa3921`. Script: [`broker-proof.ts`](apps/agents/src/broker-proof.ts). The payer was a team-owned member (grant #1 offers `x407-credit` only; both non-member and low-headroom member `exact` HBAR fallbacks were run separately against `/api/demo/dual` below).

Each appraisal or class C broker run creates a fresh sandbox from template `builtin:node`, timeout 120 s, network `none` or `allowlist` (org egress allowlist `api.anthropic.com` and `x407-live.vercel.app`), then stops it right after the run (`apps/web/src/lib/sandbox/runner.ts`), so there is no permanent "x407 project" in Sandscale; the evidence is the `sandboxId`/`runId` in the HCS proof (and for `#96` onward, the Sandscale run receipt in `"appraisal-proof"` chunks). Sandscale run receipt (provider record, Firecracker microVM); not a TEE, no hardware attestation; the verifier trusts that the server copied Sandscale's record; anyone with access to the Sandscale org can re-check via traceId/auditEntryId. The broker currently takes the upstream secret from the server's environment (`secretSource` is `server-env`); injecting it from the sandbox vault waits for a second admin permission and is not yet demonstrated.

### Class B lease (testnet)

A revocable lease in AccessGrantRegistry, between team-owned accounts: grant #2 registered [`0x5a38aa0a…804b`](https://hashscan.io/testnet/transaction/0x5a38aa0a38884ee6c99573ad9f52f05d052bb5f572bdf7f94eb1aea52e42804b); lease to the borrower [`0xe2ffdfe0…1a27`](https://hashscan.io/testnet/transaction/0xe2ffdfe0b333be6227f9a995b95ee1deb12f2e214fffe6f116b5f645fead1a27) (`leaseActive` true); revoked [`0xac891b4d…4250`](https://hashscan.io/testnet/transaction/0xac891b4da857f8684892f57d8efa024641a4f39f11e575417a21e59a7d274250) (`leaseActive` false). The registry records and revokes the lease; a service has to check `leaseActive` on each request to enforce it, and a secret already disclosed cannot be recalled.

### ERC-20 escrow and a new member (testnet)

- AssetEscrow with ERC-20 support deployed at `0xa7c7fd8b45f9242472aa1a7572e8c376ea5ce440`: [`0x554f8a2c…c3d8`](https://hashscan.io/testnet/transaction/0x554f8a2c10ad3ca1867f9434e2e8c5543a4c01c10f95458b4002e20a4d58c3d8). An ERC-20 deal ran through it in epoch 130 (see the contracts section above).
- The `test` account joined the circle: [`0x79f9f38f…d67a`](https://hashscan.io/testnet/transaction/0x79f9f38f3317a24b8742b6901b77b29f338a87e45e9ab8ad1890c2e1d1b9d67a).

### Quick barter with discount, finder share and cashback (testnet)

Epoch 134, between team-owned accounts: seller `0x3521539a…5EF8` (the member of the ERC-20 demo), a new buyer `0x83ebC35c…2eC4` and a new finder `0x69bf5487…27Fd`. The seller listed 300 demo tokens (ERC-20, class A, held by the escrow) for 20 mUSD with a 10% discount, a 5% finder share (paid out of the discount) and 5% cashback; the listing was discoverable (HCS message 46) and the buyer accepted it naming the finder (message 47).

| Amount | Value |
|---|---|
| List value | 20 mUSD |
| Discount (10%) | 2 mUSD, so the price is 18 mUSD |
| Finder share (5% of the value, taken from the discount) | 1 mUSD, so the buyer's debt to the seller is 18 + 1 = 19 mUSD |
| Cashback (5% of the price) | 0.9 mUSD from the seller to the buyer |

The three legs were committed in one `X407Bundles` transaction after all three parties signed the terms: buyer → seller 19, seller → finder 1, seller → buyer 0.9 mUSD (HCS message 48).

- Escrow lock (300 tokens, price 19 mUSD, kind ERC20): [`0x240b5171…a900`](https://hashscan.io/testnet/transaction/0x240b5171ead925d6780856004392c819577a0d78abd37ce3b3e1a24aae1ea900)
- Bundle commit: [`0xea991b78…81e0`](https://hashscan.io/testnet/transaction/0xea991b7840b2245bf82723d112ac4424d519e0705652f4b795fffad750db81e0), terms hash `0xb7c9960c…ead1`.
- Clearing: the buyer and the seller owe each other, a two-party cycle, so `clearCycle` removed 0.9 mUSD from both edges: [`0xff539b32…70ce`](https://hashscan.io/testnet/transaction/0xff539b3273fa5289a2a2b32af45a6fc10de6feabee4630faee5d78d0757f70ce). Remaining: buyer → seller 18.1, seller → finder 1.
- Payment phase: the buyer paid 18.1 mUSD to the seller [`0xd4b2a298…cd96`](https://hashscan.io/testnet/transaction/0xd4b2a29809ee8bdacbac39b38f283799bb94b4e3521f793f3623fb2ad290cd96); the seller paid the finder 1 mUSD [`0x46c4d3c3…7512`](https://hashscan.io/testnet/transaction/0x46c4d3c3231079636a858df06bdae714a19430fb29909708e87c7a81209a7512). The escrow reported the deal paid and released the tokens to the buyer: [`0x20098c20…89ff`](https://hashscan.io/testnet/transaction/0x20098c20c6bb5e57982e67262664992b9c71947b912bb80c331a9bde1b6689ff); the buyer holds the 300 tokens and the finder received 1 mUSD.
- Net: the buyer paid 18.1 mUSD in cash and 0 was settled from stake; the seller received 18.1 mUSD and paid the finder 1.

The listing, accept and bundle preparation went through the live API; the bundle was relayed by the operator endpoint. Not shown: an off-chain delivery (classes B, C and D) in a quick barter, and any outside party; every account is team-owned.

### Barter demo: NFT (class A) for a sandboxed compute job (class D, a price appraisal run in an isolated sandbox)

Epoch 133, between two team-owned members: `test` sells an ERC-721 NFT for 40 mUSD, `borrower` sells one price appraisal run in the isolated sandbox for 25 mUSD. This is a demo compute job, not GPU hours.

- Listings, counter-offers, agreement, delivery and confirmation are signed entries on HCS (messages 37 to 44).
- Compute job delivered: appraisal HCS message 36, sandbox run `65ce84fc-e96d-465c-8871-83d3b4e4e0d8`. The buyer confirmed it before the bundle (message 44).
- NFT locked in escrow deal #2: [`0xc1c1f530…85cc`](https://hashscan.io/testnet/transaction/0xc1c1f53027bf2add126381167511f362dcd24ef2c86cbb8faa246b65084f85cc).
- Bundle commit (`X407Bundles`), both legs atomically: [`0x8a1f1d6e…ab07`](https://hashscan.io/testnet/transaction/0x8a1f1d6e01a8ee9ce4cbe29bfaaba721edd5ad1ffbbb4a76ad461e6ba431ab07).
- Cycle clearing, 25 mUSD on each edge (50 of 65 cleared): [`0xd4ceda63…0ce8`](https://hashscan.io/testnet/transaction/0xd4ceda639ecec14cf89480466c5c089a719399c95d97ea7d58ff4ad102ba0ce8).
- Cash payment of the remaining 15 mUSD in the Payment phase: [`0x390c8c3c…8727`](https://hashscan.io/testnet/transaction/0x390c8c3c279d674d43961f5fed2cdab61b13c398a62ac213466c0ae4caa78727).
- Escrow release, the NFT is now owned by `borrower`: [`0x1e6efa49…1e66`](https://hashscan.io/testnet/transaction/0x1e6efa49d97018bfdf748b2b2d532149168bf78b84a5f8a078fe58c47e6d1e66).
- Epoch report: [`/api/circle/epochs/133`](https://x407-live.vercel.app/api/circle/epochs/133) (gross 65, cleared 50, paid 15, remaining 0). ENS status needed no change (both members stayed Active).

### Timelock governance on a separate demo circle (testnet)

A timelock governance change was shown on a separate demo circle (`MockUSD` reused; the main circle `0xa9bd…0f87` stays open with `owner` = `0x0`, and `X407_CIRCLE_ADDRESS` was not changed):

- `TimelockController` (15 s delay, proposer/executor = team `borrower` `0x4d1aC051…3C73`, admin = `0x0`): [`0xD9815FCE…A5d7`](https://hashscan.io/testnet/contract/0xD9815FCE3e358557dEFe10765d28a4FEe935A5d7), deploy [`0x6c15d407…77ff`](https://hashscan.io/testnet/transaction/0x6c15d4077d0f7d1dd6227f39d4ffb0321ccd21ba1f81486847451edbe82777ff).
- Demo `X407Circle` (owned by the timelock): [`0x7087c850…5365`](https://hashscan.io/testnet/contract/0x7087c8502De79DBdb249d5F58F37f40F4fDc5365), deploy [`0x0a26fdee…d9f9`](https://hashscan.io/testnet/transaction/0x0a26fdeee7eab0bd1bf569d9ffc860eb9d0e68517ca4ffc26e157b6fabfdd9f9). Direct `setParams` from `borrower` reverted `NotOwner()` (`0x30cd7471`).
- `schedule` `setParams` (`feeBps` 10 → 15): [`0x20c7ad32…40cf`](https://hashscan.io/testnet/transaction/0x20c7ad32bfe96316ef2c228bdd9c89abd2ef65d818fa4ffd9825de96dfc140cf).
- `execute` after >15 s delay: [`0xdf1cced6…761b`](https://hashscan.io/testnet/transaction/0xdf1cced65eef1e95e9f188c8205bbb0f83e0b17e8c5d6e6b488365b5cfa4761b); `params` stayed `(8000, 1000, 10, 10000000000)` in epoch 1 while `pendingParams` recorded `(8000, 1000, 15, 10000000000)` effective from epoch 2 (confirmed on-chain in epoch 12: `params()` returns `(8000, 1000, 15, 10000000000)`).

### Price appraiser

- **Rule run (HCS message 31):** An initial appraisal ran in the sandbox with its input and output hashes recorded on HCS (message 31, transaction `0.0.11747695@1796491502.443787489`).
- **LLM-assisted run in Sandscale with run receipt (`claude-sonnet-5-5`, HCS message 96 — main proof):** Mode `"llm"` ([`appraise-llm.ts`](apps/web/src/lib/sandbox/appraise-llm.ts), [`appraiser.ts`](apps/web/src/lib/sandbox/appraiser.ts), [`llm-sandbox-program.mjs`](apps/web/src/lib/sandbox/llm-sandbox-program.mjs)) runs `claude-sonnet-5-5` inside a Sandscale allowlist sandbox (`api.anthropic.com`), checks strict JSON schema (`parseLlmProposal`), clamps proposals to the rule band (`combineWithRule`), fetches the Sandscale trace (`traces.list`/`traces.get` with `3×1 s` retries, `receipt: null` fallback if traces lag) in [`runner.ts`](apps/web/src/lib/sandbox/runner.ts), and stores `rubricHash`, `inputHash`, `llmRequestHash`, `llmResponseHash`, and `outputHash` plus gzip-compressed `"appraisal-proof"` chunks (`programHash`, `sandboxInputHash`, and the run receipt) durably on HCS (`publishProofChunks` / `reconstructProofFromHcs`).
  - Live run `#96` ([`0.0.11747695@1796549714.470484516`](https://hashscan.io/testnet/transaction/0.0.11747695@1796549714.470484516), `"appraisal-proof"` chunks seq `97`–`101` on topic `0.0.11747733`) recorded `model: "claude-sonnet-5-5"`, `isolation: "sandscale"`, `sandboxId: 19c8c41a-5168-431c-ac14-b17bed62fb8a`, `runId: 13b197b2-be70-4272-9949-5037bb87574f`, `clamped: true` (`10.5` mUSD, rule band `9–11`), and a Sandscale run receipt (`traceId: 19c8c41a5168431cac14b17bed62fb8a`, `runtime: firecracker`, `isolation: microvm_firecracker`, `region: us1`, `workerId: 60a17859-0a78-4357-80b1-58acdb6a037f`) with 3 spans:
    1. `file_write` `/workspace/program.js` (`sha256: a80cd243e0db5f536092cd580f979a30f967212e8de097e34dbfbd934477ddc6`, `auditEntryId: 706d64ee-eac4-40b6-989e-62a68fc7b902`)
    2. `file_write` `/workspace/input.json` (`sha256: 39c991ac8bc445054a4c7531fc73cd96fca5922e206b11d0172f4acb7c159d2d`, `auditEntryId: c8031f89-439e-4afe-afb4-b7271f1061fc`)
    3. `command` `exitCode: 0` (`runId: 13b197b2-be70-4272-9949-5037bb87574f`, `auditEntryId: 28ef59db-bd1c-49e5-9f37-39cf33eb1927`)
  - Verified from HCS with no proof file via `node scripts/verify-appraisal.mjs 96` (10/10 checks `PASS`; 1-byte tampering fails):

    ```text
    PASS inputHash: expected=fd8074b74a64c32e98846cf9d1886cb924a9365354c117811262d9c98063d4d4 computed=fd8074b74a64c32e98846cf9d1886cb924a9365354c117811262d9c98063d4d4
    PASS outputHash: expected=52f395f64dfba36988dd1f1587306dcb4ed7b1829aa5c0844d4f7f099895d32b computed=52f395f64dfba36988dd1f1587306dcb4ed7b1829aa5c0844d4f7f099895d32b fieldsMatch=true
    PASS rubricHash: expected=c193d113cd106883da69e71a42472cf91c99289ef6c02e58a104c6909922ccb9 computed=c193d113cd106883da69e71a42472cf91c99289ef6c02e58a104c6909922ccb9
    PASS model: expected=claude-sonnet-5-5 got=claude-sonnet-5-5
    PASS llmRequestHash: expected=7372f5d829d0cce51be83bc842982395b666f802bb1871e0ebe2b8304d7438fd computed=7372f5d829d0cce51be83bc842982395b666f802bb1871e0ebe2b8304d7438fd reqBound=true
    PASS llmResponseHash: expected=9352b010914c31bbc69c47b5b24b5d028cb875eafc6725e7befecd9e55b9d3a8 computed=9352b010914c31bbc69c47b5b24b5d028cb875eafc6725e7befecd9e55b9d3a8
    PASS receiptRuntime: traceId=19c8c41a5168431cac14b17bed62fb8a runtime=firecracker isolation=microvm_firecracker region=us1 workerId=60a17859-0a78-4357-80b1-58acdb6a037f spans=3 — Sandscale run receipt (provider record, Firecracker microVM); not a TEE, no hardware attestation; re-check via traceId/auditEntryId
    PASS receiptRunId: expected=13b197b2-be70-4272-9949-5037bb87574f receiptRunId=13b197b2-be70-4272-9949-5037bb87574f exitCode=0 auditEntryId=28ef59db-bd1c-49e5-9f37-39cf33eb1927
    PASS receiptInputHash: expected=39c991ac8bc445054a4c7531fc73cd96fca5922e206b11d0172f4acb7c159d2d receiptFileSha256=39c991ac8bc445054a4c7531fc73cd96fca5922e206b11d0172f4acb7c159d2d sandboxInputMatch=true path=/workspace/input.json
    PASS receiptProgramHash: repo=a80cd243e0db5f536092cd580f979a30f967212e8de097e34dbfbd934477ddc6 programHash=a80cd243e0db5f536092cd580f979a30f967212e8de097e34dbfbd934477ddc6 receiptFileSha256=a80cd243e0db5f536092cd580f979a30f967212e8de097e34dbfbd934477ddc6 path=/workspace/program.js
    OVERALL: PASS (appraisal #96, isolation=sandscale)
    ```

  - Sandscale run receipt (provider record, Firecracker microVM); not a TEE, no hardware attestation; the verifier trusts that the server copied Sandscale's record; anyone with access to the Sandscale org can re-check via traceId/auditEntryId. Every appraisal is rule-bounded advice, not a market oracle.
  - Earlier runs: `#80` ([`0.0.11747695@1796547053.550474505`](https://hashscan.io/testnet/transaction/0.0.11747695@1796547053.550474505), `sandboxId: e728b281-6e73-4a88-8dbd-cabc5dbd51fd`, `runId: e9a34761-ee9a-4c8c-827f-045618f81501`) — verified without a proof file, before receipts (`node scripts/verify-appraisal.mjs 80` prints `receipt: none (older run)` and `OVERALL: PASS`); `#72` (`sandboxId: 8c5526cb-4e51-4b27-b8a0-bfd73f8619e6`, `runId: a7acb4f6-b9a3-4f88-a34b-1551c77fc803`) kept proofs in server memory only.

### HBAR credit (x402, Blocky402) and ENS

A full credit cycle on the production deployment, between team-owned accounts:

- Loan paid to the provider over x402 (Blocky402): [`0.0.7162784@1796487119.337496934`](https://hashscan.io/testnet/transaction/0.0.7162784@1796487119.337496934).
- Repayment: [`0.0.11747707@1796487654.406768347`](https://hashscan.io/testnet/transaction/0.0.11747707@1796487654.406768347).
- ENS credit limit raised from 3.3 to 3.5 after the repayment: [`0xe81bf9f2…1f5d`](https://sepolia.etherscan.io/tx/0xe81bf9f2c693771971b5a22680ee4b7faed306728acfb6d8251768594f0a1f5d).
- Audit log: HCS topic [0.0.11747733](https://hashscan.io/testnet/topic/0.0.11747733). x407 account [0.0.11747695](https://hashscan.io/testnet/account/0.0.11747695).
- ENS Sepolia names `x407.eth` and `credit.x407.eth`; ERC-8004 agent ID 353.
- **Exact fallback live (non-member pays HBAR):** `GET https://x407-live.vercel.app/api/demo/dual` ([`route.ts`](apps/web/src/app/api/demo/dual/route.ts), [`demo-dual.ts`](apps/web/src/lib/data/demo-dual.ts)) returns a 402 offering `x407-credit` (1 mUSD, `extra.circle`) and `exact` (`0.1` HBAR) to the same provider `0x40fbdc26e97887019ee408a8aeda571572814cfb`. A fresh non-member payer [`0.0.11759712`](https://hashscan.io/testnet/account/0.0.11759712) (created in [`0.0.11747707@1796547379.945265663`](https://hashscan.io/testnet/transaction/0.0.11747707@1796547379.945265663); `headroom` 0) chose `exact`, paid `0.1` HBAR ([`0.0.7162784@1796547423.872385601`](https://hashscan.io/testnet/transaction/0.0.7162784@1796547423.872385601), mirror `SUCCESS`, payer −0.1 HBAR, provider +0.1 HBAR), and received HTTP 200 `{"result":"testnet demo delivered"}`. Scripts: `apps/web/scripts/hedera/exact-fallback-create.mjs`, `apps/web/scripts/hedera/exact-fallback-proof.mjs`; record: `deployments/hedera-testnet.json` → `"exactFallback"`.
- **Exact fallback live (active member with insufficient headroom):** `TEST` (`0.0.11747706`, `0xec41…5077`) was `Active` with `exposure` `0` and headroom `80.2288` mUSD; withdrawing stake ([`0xb181d166…8c8c6`](https://hashscan.io/testnet/transaction/0xb181d166a3b18a2ea9bdd6a10547f6bde212fb664b3b8f68e4a3f6235d68c8c6)) lowered headroom temporarily to `0.33` mUSD, so `X407PaymentClient` chose `exact` (`0.1` HBAR) for the `1` mUSD credit request on `GET https://x407-live.vercel.app/api/demo/dual` and received HTTP 200 (`0.0.7162784@1796549268.929609668`, [HashScan](https://hashscan.io/testnet/transaction/0.0.7162784-1796549268-929609668), mirror `SUCCESS`). `approve` ([`0x9400e02e…c4af`](https://hashscan.io/testnet/transaction/0x9400e02eaef23fb1768a02e1d97d6bea364d3ad66179bc3cd0cced925a25c4af)) and `addStake` ([`0xd3c0cc9e…121e`](https://hashscan.io/testnet/transaction/0xd3c0cc9e1c4dc2b16e8b433073320d4cad1540b4ecdc2ae9266f997be4a4121e)) restored stake to `99.9735` mUSD, headroom, and `Active` status. Script: `apps/web/scripts/hedera/exact-headroom-proof.mjs`.

### Earlier testnet run, 5 December 2026

Borrowers and provider in this run were builder-owned test accounts, so every message is `internal-ledger`. None of it is revenue or an independent user.

- Registration on ENS Sepolia: `borrower` [credit keys](https://sepolia.etherscan.io/tx/0x97fcb40c286bb86e3a8f982918b617941699bf85e0cae4bb9640b882dde365c4), [profile](https://sepolia.etherscan.io/tx/0x118a21c06d8ca811288c4802479180044809adfcc910ba9f61bd1385fb3588b1); `provider` [credit keys](https://sepolia.etherscan.io/tx/0xe9cbf65dd671c8b0d53bcfadc3b4886f7e145a494f1844fb4f149d628d99a89a); `test` [credit keys](https://sepolia.etherscan.io/tx/0xc77e99e34797714aae1e51f825e319cea3975191b1b97fe8bb921f703718c355).
- A 4 HBAR request was refused against the ENS limit of 3 (HCS message 6).
- Loans paid to the provider over x402: [0.1 HBAR](https://hashscan.io/testnet/transaction/0.0.7162784@1796485693.971451645), [0.05 HBAR](https://hashscan.io/testnet/transaction/0.0.7162784@1796485707.341221369).
- Repayment of 1.6 HBAR (0.1 principal, 1.5 conserve-mode fee): [transfer](https://hashscan.io/testnet/transaction/0.0.11747707@1796485718.403130079).
- The AI credit officer proposed 4; conserve mode capped the raise at 10%, so the ENS limit moved from 3 to 3.3 and score from 50 to 55: [ENS update](https://sepolia.etherscan.io/tx/0xdca59db56227ce18d23c55d78864e3d12c3c9ed593e5dd4a85f89d5def19cc00) (HCS messages 12 and 13).
- Forced default of the `test` borrower (HCS message 14), then its name was removed: [prune](https://sepolia.etherscan.io/tx/0xf3b59817c578632191715d5b7534662e98931dcd115ab1c7c5d29009f2d5bc66). Its next request was refused (message 15).
- Operator approval threshold (limit above 10 HBAR): verified in tests, not triggered live.

### Bonded deals and ownership escrow (testnet)

Deployed against the live circle (`0xa9bd…0f87` unchanged): `X407Deals` ([`0x4d20c48b…9032`](https://hashscan.io/testnet/contract/0x4d20c48bb0f7ee622590a402c6139c065b099032), deploy [`0xa83e5cec…589a`](https://hashscan.io/testnet/transaction/0xa83e5ceced8f22aef2cdad2f4694160a534259b221036a20fa192196470f589a)), `OwnershipEscrow` ([`0x2f9a3cd9…6349`](https://hashscan.io/testnet/contract/0x2f9a3cd99491fd608ba1cbbef2d91a72e07c6349), deploy [`0xe004638b…d0cb`](https://hashscan.io/testnet/transaction/0xe004638b542473cee1f5b4231ec53479a47ed5d36172078de77e48459c6ad0cb)), and `MockOwnable` ([`0xecc21dbb…3bcb`](https://hashscan.io/testnet/contract/0xecc21dbb4756b1993737037bbdc126bf53ae3bcb), deploy [`0x8b53a4b8…2c0b`](https://hashscan.io/testnet/transaction/0x8b53a4b8e99a7ce5ed5a8b7d3f571c162334f750b2a6637991abe9f143af2c0b)).

- **Bonded deal, refund ruling (on testnet):** open with a 10 mUSD bond ([`0x95df3852…0f41`](https://hashscan.io/testnet/transaction/0x95df3852d60eedd82350e7feba8899f5bc1a673a88bb06352b77c42ad5160f41)), delivered ([`0x655adf03…6c3e`](https://hashscan.io/testnet/transaction/0x655adf030ab4d355f196c5cf3364cc19b461f72163c5d465cfed6442b9106c3e)), buyer dispute ([`0x2f677c10…280b`](https://hashscan.io/testnet/transaction/0x2f677c107d6bb14a35c9b8ac563a1bdd5f4d3ad039c8dc9e809a2eb3df5f280b)), and arbiter ruling refunding 10 mUSD to the buyer ([`0x37685940…e107`](https://hashscan.io/testnet/transaction/0x37685940bb588028bf3ae01e9c8d988c1a3dae6ba6ca113df6e66f1778d0e107)). Honest note: for this demo the arbiter is the team borrower account `0x4d1aC051…3C73` (demonstrating the mechanism, not neutral arbitration).
- **Bonded deal, release without dispute (on testnet):** open with a 5 mUSD bond ([`0x0261951b…9dfd`](https://hashscan.io/testnet/transaction/0x0261951b719349c60c188639d9935a05b833a9d7c4501f5fcfb9091663c69dfd)), delivered ([`0x5ff25821…689d`](https://hashscan.io/testnet/transaction/0x5ff2582197d9df66651999298918352ee3afd138afef830b79d2c76b08cf689d)), and released by a third party after the 5-minute window ([`0x77b4fee9…db7f`](https://hashscan.io/testnet/transaction/0x77b4fee9ab48effaafd997b2f0e4c29b5a5ce97e2b97bbbc73409c517020db7f)).
- **Ownership escrow, epoch 166 (on testnet):** announce for 10 mUSD ([`0x1a089425…6796`](https://hashscan.io/testnet/transaction/0x1a089425551ef66a1f1ba0ef201cd9114f8a4576f8d7daac07334f50f6b36796)), `transferOwnership` to `OwnershipEscrow` ([`0xd0901463…8276`](https://hashscan.io/testnet/transaction/0xd09014638491e2d681b56ecbe11897de65539cd1d6c277c2a3df9fe4d0078276)), lock ([`0x9d9e25da…75e5`](https://hashscan.io/testnet/transaction/0x9d9e25dad2e1cd137678c285d6bb2a9c6358cecd7298fd0e902a35648e5875e5)), buyer 10 mUSD voucher ([`0xde8688b1…8c3d`](https://hashscan.io/testnet/transaction/0xde8688b1febf43cd784110dbf893cb574801b591101d4a61cf3cd8cbee0b8c3d)), cash `settle` ([`0x3f7293a1…fb53`](https://hashscan.io/testnet/transaction/0x3f7293a151bfc5a3082a50cd76d3563090cb51bc0fd837483c86cec06a89fb53)), `complete` ([`0x2493f9ab…6d79`](https://hashscan.io/testnet/transaction/0x2493f9abda2fec1e1a355af2d87a4538ea897247b01579efb48ead768a0b6d79)), and new owner calling `bump` ([`0xab39ba89…bcad`](https://hashscan.io/testnet/transaction/0xab39ba893a60a5283ded096297aa0d56d88fe9ff8e4f518f4be995a4d712bcad)). Supports single-step OpenZeppelin `Ownable` only.
- **Not demonstrated on testnet:** `cancelExpired` (`OwnershipEscrow`) and `expireDispute` (`X407Deals`) (Foundry tests only).

### Circle v2 demo: opt-in auto-settle, rotating voucher key, reactivation, and relayer exit (testnet)

Circle v2 demo (separate circle `0xc850…e049`, from the TEST account; the main circle `0xa9bd…0f87` is unchanged). Two members joined with 20 mUSD each (TEST [`0xcf7b171c…efd1`](https://hashscan.io/testnet/transaction/0xcf7b171c4eea503f446f8d3823c7674c9eb814cf7487e14f0e8fc5a17c6befd1), a fresh debtor account [`0xe33c9f3c…b1e0`](https://hashscan.io/testnet/transaction/0xe33c9f3c3351bdba63b8cd07873f6d46df0d2dbe78db33194399efe8d1dbb1e0)). The debtor opted in to auto-settle ([`0x1dbabf73…1930`](https://hashscan.io/testnet/transaction/0x1dbabf73045fc9f18137ae357323735e498557601dbeeb9009868a31543c1930)) and named a voucher delegate key ([`0xbc29eaf6…a31e`](https://hashscan.io/testnet/transaction/0xbc29eaf6aa21b94b2b4c2ce78bfd26b262fa831a5f72792e3973f2177704a31e)), valid from the next epoch. In epoch 2 a 10 mUSD voucher signed by the delegate (not by the debtor's own key) was registered ([`0x2edd8c23…6f41`](https://hashscan.io/testnet/transaction/0x2edd8c23cc9344f28d04c0c8745088f2ddc5468fa17aa2c3bf200ae802556f41)); the debtor then rotated the key ([`0x1d8342c2…c19b`](https://hashscan.io/testnet/transaction/0x1d8342c2f8aa6aca031396cd1818a6d612bd2cee7a4428bb3b9fc91cc5fbc19b)). In epoch 3 the old key was refused with `BadSignature` (checked with `eth_call`, so there is no transaction for the refusal) and a 2 mUSD voucher signed by the new key was registered ([`0x4b6f8a0b…5456`](https://hashscan.io/testnet/transaction/0x4b6f8a0b78b615f2bae0cd391b76df2cab695c47299b3c5979e216b96a955456)). The debtor never paid. After Final, `settleFromStake` paid the creditor 10 mUSD ([`0x342ae5dd…4846`](https://hashscan.io/testnet/transaction/0x342ae5dd3e110074141073c46735d97b54fa74b9aa41d0796e47fea023684846)) and then 2 mUSD ([`0xeec7dc30…5e915`](https://hashscan.io/testnet/transaction/0xeec7dc303bd7cbcd50a64e16a75353cfd45539313c827da96e8c6d41caa5e915)) from the debtor's free stake (20 → 10 → 8 mUSD); the debtor stayed Active, with loss 0 and settled history 0 (only cash payments raise it). Script: `apps/web/scripts/circle-v2-demo.ts`; record: `deployments/hedera-testnet.json` → `circleV2Demo`.

Circle v2 demo, round 2 (same demo circle `0xc850…e049`, epochs 10 to 13). **Default, suspension and reactivation.** A member that had turned auto-settle off ([`0x147aaf01…c694`](https://hashscan.io/testnet/transaction/0x147aaf01d5706c593ff1d572024c9f9609c30801772845928105e8457c40c694)) paid a 3 mUSD voucher in cash ([voucher `0x98b9f657…9326`](https://hashscan.io/testnet/transaction/0x98b9f6577d0222c7ab186fb0b525c4fc01bafedad22d0c84e11b427fd7809326), [cash settle `0x3c8eb7c4…f998`](https://hashscan.io/testnet/transaction/0x3c8eb7c476d9120cf5f17bf7a7fbec240756196a4c0731c4ba4f42f97b2bf998)), so its settled history grew to 3 mUSD and its limit to 6.7 mUSD (stake 8 mUSD). It then did not pay a 5 mUSD voucher ([`0xae85edb4…fb22`](https://hashscan.io/testnet/transaction/0xae85edb44e713439c6c6834add33130a7ae49237f5246fabef3f248241a9fb22)); after Final, `settleFromStake` ([`0x0de84214…013f`](https://hashscan.io/testnet/transaction/0x0de84214ef126e878ff67b72a567e375538cb18040e143411a62b0dfe9c3013f)) took the 5 mUSD from the stake (8 → 3), the member became Suspended with limit 0 and 5 mUSD recorded as defaulted. A reactivation with a fresh stake that would leave the stake under the defaulted amount was refused (`StakeTooLow`, checked with `eth_call`). `reactivate(7 mUSD)` ([`0x851be8db…9cfc`](https://hashscan.io/testnet/transaction/0x851be8db2edb2168423e2944eee48b14ebe87888861a0af6bb70cf4236079cfc)) made the member Active again with stake 10 mUSD, settled history 0 and a limit of exactly 8.0 mUSD (stake × 80%; with the old history it would have been 8.3). **Exit through a relayer with a signed maximum fee.** The member signed (EIP-712) an exit request and an exit completion with a maximum fee of 0.05 mUSD; a relayer (the TEST account) submitted the request with a fee of 0.04 mUSD ([`0xe4d2afd4…7f44`](https://hashscan.io/testnet/transaction/0xe4d2afd4d59afbbc5a2e91d5621ec805277a40d96fcf09315db4721e93d97f44), fee taken from the stake: 10 → 9.96, `isMember` false from then on); completing before the exit epoch was Final was refused (`ExitEpochNotFinal`, `eth_call`); after Final the relayer completed it ([`0x9b94a90f…0e5e`](https://hashscan.io/testnet/transaction/0x9b94a90fe979d4e01f00dfe73a30598cfa4a474cec514698ec44601e01370e5e)): the member received 9.92 mUSD (the whole stake minus the 0.04 fee), the relayer 0.04 mUSD, and the member is `None` again. Script: `apps/web/scripts/circle-v2-demo-2.ts`; record: `deployments/hedera-testnet.json` → `circleV2Demo.round2`.

- **`repayLoss` on a real creditor loss (testnet, same demo circle `0xc850…e049`, epochs 176 to 178):** the debtor (the TEST account) paid cash to build a settled history of 10 mUSD, reduced its stake, and registered a voucher that its stake could not cover; the default ([`0x43cda7ac…4dc2`](https://hashscan.io/testnet/transaction/0x43cda7ac2af020c7727feb57347d9d3f3314e33e56b8c95a98223c3da17b4dc2), `settleFromStake`) left a creditor loss of 0.5 mUSD with stake 0 and reserve 0. `repayLoss` ([`0xcf7b8421…61f4`](https://hashscan.io/testnet/transaction/0xcf7b84218f0ebaaca0625566a24f2976dc40e0085d7aba411d1e36da1d3361f4)) then paid the 0.5 mUSD to the creditor (the borrower account `0x4d1aC051…3C73`): `lossOwed` 0.5 → 0, `lossRepaid` 0 → 0.5, creditor balance 20 → 20.5 mUSD, reserve unchanged at 0 (both transactions `SUCCESS` on the mirror node). Script: [`repayloss-proof.ts`](apps/web/scripts/repayloss-proof.ts). Earlier attempts with a plain stake-covered default correctly reverted with `NothingToRepay`, because with `limitBps` 8000 the stake covers a default of one's own limit; the loss path needs a limit above the stake. Member-signed `settleFor` and `withdrawStakeFor` submitted by a relayer also ran on this demo circle ([`0xbf8d0289…0c97`](https://hashscan.io/testnet/transaction/0xbf8d02896e2787ee4065fccd8cd6f7f5dac4abb5331c6d61f8c19004603c0c97) / [`0x3292fb21…d8e9`](https://hashscan.io/testnet/transaction/0x3292fb21154420ed8ef075f1a9c4e0bf121f206672d17babf50ad29678f0d8e9), both mirror `SUCCESS`; settle 0.1 mUSD, stake 1 → 0.9 mUSD, action nonce 0 → 2; script [`apps/web/scripts/relayer-proof.ts`](apps/web/scripts/relayer-proof.ts)).
- Both the member and the relayer are accounts of the team (and the delegate keys in round 1 are held by the team); the demos show the mechanism, not independent users. A member's signed action is bound to its own key, a sequential nonce and a deadline; the relayer chose a fee below the signed cap.
- All of this happened on the demo circle (`0xc850…e049`); the main circle (`0xa9bd…0f87`) and its members are unchanged (`settleFromStake` and the round 2 flows were run directly against the demo circle, since the live app, keeper cron, and marketplace read the main circle only).
- Cost: round 1 deploy 4.63M gas (about 8.1 HBAR), round 1 run about 10.5 HBAR in fees plus 2.5 HBAR sent to the debtor for gas; round 2 spent 1.46 HBAR from TEST (TEST has 6.66 HBAR left).

### Encrypted one-time codes and verifiable license delivery

**One-time code sale, live on testnet (epoch 173).** A demo code (`beta-invite`, 1 mUSD, a demo string, not a real invite) was sold between two team-owned members (`0x3521…5EF8` to `0x83eb…2eC4`) on the production app: listing with `ciphertextHash` and `keyCommitment` and the encrypted code vault, accept, key release only after the buyer's voucher was verified, local decryption and confirmation (HCS messages 61 to 65); the voucher was registered through `X407Bundles` [`0x19224c37…6f3b`](https://hashscan.io/testnet/transaction/0x19224c370d6d6765be828beb8b82285ea2f7059d866145d9c62d2b202c716f3b) (HCS message 66) and paid in cash in the Payment phase [`0x11b6c664…c717`](https://hashscan.io/testnet/transaction/0x11b6c66413b3a93ad3dc4558e0e31f1fba76f6639e09cd3f49b68f14de54c717) ([`/api/circle/epochs/173`](https://x407-live.vercel.app/api/circle/epochs/173): remaining 0). A second code (`gift-card-code`, HCS messages 67 to 71) was refuted by the buyer ("code already used"): `bundles/prepare` then answered 409 and re-listing the same code answered 409, so nothing was registered or paid. Script: [`code-sale-demo.mjs`](packages/contracts/script/code-sale-demo.mjs). File and license delivery below was first covered by tests and then run live on testnet in epoch 224.

Implemented and tested in [`digital-delivery.ts`](apps/web/src/lib/circle/digital-delivery.ts), [`board.ts`](apps/web/src/lib/circle/board.ts), [`digital-delivery.test.ts`](apps/web/src/lib/circle/digital-delivery.test.ts), and [`marketplace.test.ts`](apps/web/src/app/api/circle/marketplace.test.ts) (mock-mode E2E + unit tests; the license and file path also ran live on testnet in epoch 224, see the last bullet):

- **Encrypted one-time codes (`beta-invite` is `demonstrated` after the epoch 173 sale; `gift-card-code` and `license-key` stay `supported`):** listings commit `ciphertextHash` and `keyCommitment`, `/api/circle/deals/[id]/release` gates decryption key release on a verified voucher, concurrent refutes (`"code already used"`) are exclusive, and listing `DELETE` / takedown is blocked once accepted or key-released.
- **Verifiable file/license delivery:** domain-separated Merkle roots (`0x00` leaf / `0x01` node), X25519 key sealing (`sealKey` / `unsealKey`), and `verifyFileCheatingProof` (`key-mismatch` and `merkle-mismatch` dispute proofs).
- **Live license delivery on testnet (epoch 224):** [`apps/web/scripts/license-proof.ts`](apps/web/scripts/license-proof.ts) sold a license file twice through the app's own marketplace API. In the first sale the delivered file's Merkle root equals the listing's `fileRoot`; the buyer decrypts it, a false cheating claim is rejected (HTTP 409), the buyer confirms, a bundle registers the voucher, the buyer pays 1 mUSD in cash and the seller's `X407Deals` bond is released. In the second sale the delivered file's root differs; the buyer's Merkle chunk proof is accepted by the server, `bundles/prepare` refuses the deal (409) so no voucher is ever registered, and the arbiter rules the whole 2 mUSD bond to the buyer, so the seller is paid nothing. The accounts are team-owned, the token is `MockUSD`, the proof check runs in the app server (not on chain) and the arbiter is a single team account. Transactions are listed in [CLAIMS.md](CLAIMS.md).

### Local simulation, swarm & load scale, and live ring / keeper slash (testnet)

- **One-command local demo (`pnpm demo:local`):** [`packages/demo/src/main.ts`](packages/demo/src/main.ts) boots local `anvil` (chainId 296), deploys the real `Deploy.s.sol` contracts, funds 4 agents, locks an NFT in `AssetEscrow`, runs the real solver, and settles cash in ~90 s (85 mUSD gross, 60 mUSD cleared, 25 mUSD paid in cash; uses anvil test mnemonic, not Hedera testnet).
- **Swarm & load simulations ([`docs/GAS-AND-SCALE.md`](docs/GAS-AND-SCALE.md)):**
  - `pnpm demo:swarm`: 8 rule-based agents across 4 simulated epochs on anvil; gross debt `446` mUSD = `312` cleared + `133` paid in cash + `1` taken from stake (`mallory` defaults in epoch 3 and becomes Suspended).
  - `pnpm demo:load`: 18 members, 200 obligations (`2,322` mUSD gross); 30 cycles cleared `1,154` mUSD (`50%`) locally in `1.9 s`; 370 transactions consumed `47,065,625` gas (about `86.6` HBAR estimated at Hashio's `1,840` gwei gas price; local anvil measurement, not testnet).
- **Realistic multi-cycle epoch with live `x402` (`x407-credit`) paid calls, cleared by the production keeper (epoch 207 — main testnet proof):** In [`/api/circle/epochs/207`](https://x407-live.vercel.app/api/circle/epochs/207) on the main circle (`0xa9bd…0f87`), eight team-owned agents (`TEST`, `0x3521`, `0x83eb`, `fresh1`, `fresh2`, `new1`, `new2`, `new3`) signed `24` asymmetric obligations worth `71.5` mUSD. Fourteen of them came from real `x402` paid calls with the `x407-credit` scheme: each agent hit HTTP `402`, signed an EIP-712 voucher, retried, and the production facilitator (`/api/x402/settle`) registered it on-chain (`3` against production `/api/demo/dual`, [`0xbdc22905…a5df`](https://hashscan.io/testnet/transaction/0xbdc229059eb6aa1839d0cdcbf7a700f484ec55bfad5853f2f79751aa5f74a5df), [`0x8a61708e…e293`](https://hashscan.io/testnet/transaction/0x8a61708e454915a846daf8d2df51969e10d9ab89c3dc72c503f1e2650db6e293), [`0x03d53660…0532`](https://hashscan.io/testnet/transaction/0x03d53660380e4ce341dcf55f1bfcebd1bf65724581fd5219bbcda38297030532), and `11` against a local seller through production `/api/x402/settle`, e.g. [`0x62dfce2b…34e5`](https://hashscan.io/testnet/transaction/0x62dfce2b4f2c3cb260d7c214e98fedcc0ebaf06b054c175af609a68b82b634e5)); the other ten were signed by the debtor and registered directly. Nobody ran the solver by hand: the production keeper (`/api/cron/epoch`) cleared three cycles (`4`, `5`, and `2` members) in the Clearing window — [`0x1f8d9f15…37db`](https://hashscan.io/testnet/transaction/0x1f8d9f15bb861739dea0eac785d916e60c076cced316131bd36f752eb1ab37db) (`4` members, `5` mUSD/edge), [`0xe4274ad6…45ef`](https://hashscan.io/testnet/transaction/0xe4274ad6e7d51fb779eab7b422170d6b99812017971f9e4d2cacc9b35f2a45ef) (`5` members, `2.5` mUSD/edge), and [`0x3fbc703b…be36`](https://hashscan.io/testnet/transaction/0x3fbc703b02b74a9e31e2c8bc04cae3311637d2af161895a4baf73c8d42a7be36) (`2` members, `2` mUSD/edge) — removing `36.5` of `71.5` mUSD (`51.04%`), so only `35.0` mUSD moved as cash across `18` `settle` calls in the Payment phase (`slashed` 0, `remaining` 0; mirror node `45/45` `SUCCESS`). Honest note: `6` first settles reverted at gas estimation because the chain clock lagged a few seconds (no cost); they were re-run and paid within the Payment window. All accounts belong to the team, testnet only with no real money; script [`epoch-real.ts`](packages/demo/src/epoch-real.ts) (`pnpm --filter @x407/demo epoch:real`, or `node dist/epoch-real.js plan|setup|run|pay|report`).
- **Designed 8-member cycles cleared by the keeper (epoch 254):** On the main circle (`0xa9bd…0f87`), 26 obligations (26 distinct edges between 8 active members, all team-owned) with a gross debt of 99.6 mUSD; the production keeper cleared two 8-member cycles on its own ([`0x09c4587e…95c7`](https://hashscan.io/testnet/transaction/0x09c4587eb5ec8a18467efdd7596553e8267efad68ff79fafa1f9ed09e7c695c7), 6 mUSD per edge, 399,066 gas; [`0x56b05615…4497`](https://hashscan.io/testnet/transaction/0x56b0561591eebae1b003083ea343ce08975f27e4482b2c1940d87006c60e4497), 5 mUSD per edge, 389,466 gas), removing 88.0 mUSD (88.35%), and 10 cash settles paid the remaining 11.6 mUSD (slashed 0, remaining 0; every transaction `SUCCESS` on the mirror node). Honest note: the edges were designed on purpose to form 8-member cycles, so the 88% is much higher than the organic epoch 207 (51%); this is a demonstration that the keeper clears the largest allowed cycles, not a load test and not a measure of typical clearing. Report: [`/api/circle/epochs/254`](https://x407-live.vercel.app/api/circle/epochs/254).
- **First keeper-cleared multi-party ring on testnet (epoch 187):** In [`/api/circle/epochs/187`](https://x407-live.vercel.app/api/circle/epochs/187) on the main circle (`0xa9bd…0f87`), five members (`TEST`, `0x3521`, `0x83eb`, and two fresh accounts) signed a ring of asymmetric vouchers of `1.5`, `3`, `2`, `4`, and `2.5` mUSD (`TEST → 0x3521` 1.5, `0x3521 → 0x83eb` 3, `0x83eb → fresh1` 2, `fresh1 → fresh2` 4, `fresh2 → TEST` 2.5). Nobody ran the solver by hand: the scheduled keeper (`/api/cron/epoch`) cleared the five-member cycle in the Clearing window, `1.5` mUSD per edge ([`0xc535268b…04b3`](https://hashscan.io/testnet/transaction/0xc535268becd4e092a0eb59dd5bfb895ea9c7a085edc071f1e134aa5557ba04b3), `gas_used` `257,360`), so `7.5` of `13` mUSD (`57.7%`) disappeared with no cash moving. The debtors paid the remaining `5.5` mUSD in cash in the Payment phase; `slashed` 0, `shortfall` 0, `remaining` 0. All accounts are owned by the team. The first attempt (epoch 185) was not cleared because the keeper's per-run HBAR budget of `0.5` was just below the estimated gas of a five-member cycle (`0.5094` HBAR); debtors paid in cash with no slash, the budget was raised to `1.5` HBAR, and the ring repeated (script `packages/demo/src/ring-multi.ts`, `X407_SECRETS=<dir> node dist/ring-multi.js setup|register|pay`; earlier epoch 178 registered four 1 mUSD ring vouchers [`0x2c6cf836…0d88`](https://hashscan.io/testnet/transaction/0x2c6cf8369d1036802ae2a1dbbf5954afe2db24a2d22512dc00f7181447220d88)–[`0xf770af39…50d4`](https://hashscan.io/testnet/transaction/0xf770af392559ec6894008d7b9203c1d398bf4c0f37c4d19565cfafebe23c50d4) and paid cash [`0xfba099d5…26f4`](https://hashscan.io/testnet/transaction/0xfba099d5303000b5b5e8142a6ef51607bd25dcd104fadc47206beea3c41026f4)–[`0xc15d7fb6…85f4`](https://hashscan.io/testnet/transaction/0xc15d7fb6c76c9d2a9eb49fc807a7543ab7cfb27317b28c7225cf5499525385f4) when no solver ran).
- **Scheduled epoch keeper and live default slash (epoch 172):** [`/api/cron/epoch`](apps/web/src/app/api/cron/epoch/route.ts) runs on Vercel (gated by `Authorization: Bearer <CRON_SECRET>` or `x-cron-secret`, HTTP `503`/`401` otherwise, and capped per run by `X407_CRON_BUDGET_HBAR`, raised from `0.5` to `1.5` HBAR). Because `x407-live` is on Vercel's Hobby plan, Vercel Cron is limited to daily runs only and cannot drive 5-minute epochs. The primary scheduler is the self-redispatching GitHub Actions loop in [`.github/workflows/epoch-keeper.yml`](.github/workflows/epoch-keeper.yml) (public repo, no new account: one job calls `scripts/cron-epoch.sh` every `120 s` for ~5h40m with per-tick timeouts, guards against overlapping active runs, and re-dispatches itself via `gh workflow run`, with `schedule` `4-59/5 * * * *` as a backup starter when `X407_CRON_ENABLED` is `true`), and a local scheduler running `scripts/cron-epoch.sh` is kept as backup. Running keepers concurrently does not double-spend: [`runEpochCron`](apps/web/src/lib/circle/cron.ts) skips same-instance overlaps (`running`), [`chainCircle`](packages/solver/src/chain.ts) simulates each tx before sending, [`X407Circle`](packages/contracts/src/X407Circle.sol) reverts already-cleared/settled edges (`EmptyEdge` / `NothingToSettle`), and the route returns `"actions": []` when nothing remains (`logCircleEvents` and `syncCircleEns` also skip already-logged HCS events and up-to-date ENS records). Besides clearing epoch 187 and epoch 207, in [`/api/circle/epochs/172`](https://x407-live.vercel.app/api/circle/epochs/172) debtor `0x69bf…27Fd` left an unpaid 1 mUSD broker debt after the Payment phase, and the keeper automatically called `settleFromStake` ([`0x05dfe113…b41f`](https://hashscan.io/testnet/transaction/0x05dfe113a03d93d2096a474282b21ee158b22b4ce08111b2c057b077d777b41f), HCS message 79), covering creditor `0x40fb…4cfb` from stake and marking the debtor `Suspended`.
- **Browser wallet signing UI (`/market`):** [`wallet.ts`](apps/web/src/lib/circle/wallet.ts) and [`market-wallet.tsx`](apps/web/src/components/market-wallet.tsx) connect injected EIP-1193 wallets (such as MetaMask) on Hedera testnet chain `296` and run client-side checks (active membership, headroom, contract addresses, recomputed bundle legs and `termsHash`) before requesting any personal or EIP-712 signature.

## Credit layer

### x402 credit

`GET /api/x402/supported` advertises two kinds: scheme `x407-credit` on `eip155:296`, and `exact` HBAR on `hedera:testnet` for non-members. Credit requests carry a circle voucher: `POST /api/x402/verify` checks it (and rejects concurrent in-flight duplicates with HTTP `409`), `GET /api/x402/headroom?address=…` shows the remaining credit, and `POST /api/x402/settle` is operator-only. [`FacilitatorGuard`](apps/web/src/lib/data/facilitator-guard.ts) enforces a per-client rate limit (60 requests/min), a 60 s cooldown after 3 settlement failures, and `X407_SETTLE_GAS_LIMIT` (default `500 000` gas); these counters live in **per-process memory** and are not shared across separate serverless instances. The seller must compare the terms with its own offer; public verification does not establish the seller's intent.

For `@x402/fetch` clients ([`packages/sdk/src/x402.ts`](packages/sdk/src/x402.ts), pinned `@x402/core` `2.33.0`, unit-tested in [`x402.test.ts`](packages/sdk/src/x402.test.ts); both non-member and low-headroom member `exact` HBAR fallbacks run live on `/api/demo/dual`, and `x407-credit` ran live across 14 paid agent calls in epoch 207 via [`epoch-real.ts`](packages/demo/src/epoch-real.ts) plus [`broker-proof.ts`](apps/agents/src/broker-proof.ts)):

```ts
import { wrapFetchWithPayment } from "@x402/fetch";
import { X407PaymentClient } from "@x407/sdk/x402";

const client = new X407PaymentClient({
  signer,
  circle,
  exact: callerExactSchemeClient, // opt-in fallback supplied by the caller
  exactNetwork: "hedera:testnet",
});
const paidFetch = wrapFetchWithPayment(fetch, client);
```

### MCP server

Production exposes 9 tools over HTTP JSON-RPC at `/api/mcp` for MCP clients (`check_credit`, `request_credit`, `find_offers`, plus 6 circle/market read tools: `circle_state`, `epoch_report`, `list_listings`, `list_matches`, `get_appraisal`, `list_escrow_deals`), alongside the human-facing `/mcp` console (live tool catalog, safe read-only tool runs, copyable HTTP/stdio/client config snippets, and `/llms.txt` link). [`packages/mcp`](packages/mcp/src/server.ts) provides a local stdio bridge (`node packages/mcp/dist/cli.js`) with signing tools off by default (`X407_ALLOW_SIGNING=1` enables `sign_voucher` and `create_listing`; `X407_ALLOW_OUTFLOWS=1` also enables `join` and `settle`):

```sh
claude mcp add --transport http x407 https://x407-live.vercel.app/api/mcp
```

### ENS credit bureau

Borrower limit, score and status are public records under `credit.x407.eth` on ENS Sepolia, read at request time (`checkCredit` in the SDK). Circle limit and status are published to separate records, without touching the HBAR credit limit.

### HCS audit log

One HCS topic with two stream labels: `external-revenue` for qualifying external activity and `internal-ledger` for test or builder-owned activity. Loan, repayment, default, decision, circle-event, appraisal and access records give an audit trail; principal is not revenue.

### Credit officer

The credit officer proposes JSON `{limit, score, reason}` from a borrower's loan, repayment and default history. Its source is marked `llm` or `rule`; if the provider is unavailable or its output invalid, the rule fallback is identified explicitly. The engine applies `review()` before any ENS write: `rejected` above 20 HBAR or 1.5× the current limit, `needs-approval` above 10 HBAR, otherwise `auto`. Every proposal and verdict is recorded to HCS. For a payment, `decide()` checks status, a positive amount, the 20 HBAR cap, outstanding debt against the current limit, and whether the provider is independent of the borrower and x407. These heuristics do not prove parties are independent.

### HBAR credit lifecycle

1. A borrower submits a provider's x402 invoice. x407 reads the ENS limit and status, checks outstanding debt, the principal cap and anti-wash rules.
2. If approved, x407 signs the payment for the provider, never the borrower, and records the loan.
3. At epoch close the borrower is billed principal plus the fee. Repayment is checked on the Hedera mirror node before it is recorded as paid.
4. An on-time repayment can raise the limit by 25% up to 20 HBAR; a default sets the status to defaulted and the limit to zero.

## Economics and anti-wash

<a id="economics-and-anti-wash"></a>

The HBAR credit design uses a base fee of **1 HBAR per loan** (1.5 HBAR in conserve mode when the x407 balance is below 20 HBAR), an initial limit of **5 HBAR**, a **25%** raise after on-time repayment and a maximum principal of **20 HBAR**. In the circle, the clearing fee is `feeBps` 10 of the value cleared. These are design parameters, not measured results. Break-even for a loan: `fee ≥ risk-score cost + HCS/transaction costs + (probability of default × principal)`.

At the moment **all accounts belong to the team and external fees are 0**. No profit, revenue or prize outcome is claimed. The real service cost, default rate and margin have not been measured with independent users.

The checks reject a provider that is the borrower, belongs to the borrower's team, or belongs to the x407 team, and treat builder-owned activity as internal rather than revenue. x407 also refuses a provider that shares an endpoint host with the borrower, or that has transferred HBAR to or from it. These checks are easy to avoid with separate hosts and funding, and they do not prove independent ownership.

## Roadmap

Not built, or not yet deployed to the main live circle:

- Real USDC (HTS token 0.0.429274) instead of MockUSD as stake and settlement token (ERC-20/HTS token escrow support itself is demonstrated in epoch 177).
- Vault injection for the class C broker: its upstream secret still comes from the server's environment, so the operator can read it.
- Neutral decentralized dispute arbitration and on-chain off-chain delivery gates inside `X407Circle`: `X407Deals` adds on-chain bonded deals with arbiter ruling (demonstrated on testnet with a single team arbiter address), while off-chain board deals in `board.ts` still hold disputes unless backed by `X407Deals`.
- Decay of an inactive member's limit.
- Deploying the `X407CircleV2` features to the main production circle (`0xa9bd…0f87` stays immutable; `0xc850…e049` has demonstrated auto-settle, rotating delegate keys, reactivation of a suspended member, and relayer-submitted exit, and `repayLoss` on a creditor loss, shown in epoch 178, plus relayer `settleFor` / `withdrawStakeFor`).

---

## Deployment Checklist

- [x] `X407Circle`, `MockUSD`, `AssetEscrow`, `X407Bundles`, `AccessGrantRegistry` on Hedera testnet (chain 296)
- [x] `X407Deals`, `OwnershipEscrow` bound to the main circle
- [x] Timelock governance demo circle and `X407CircleV2` demo circle (auto-settle, rotating delegate key, reactivation, relayer exit)
- [x] Multilateral cycle clearing on testnet (epoch 69: 60 of 75 mUSD cleared)
- [x] Three-cycle realistic epoch with 14 live `x402` (`x407-credit`) paid calls cleared by the production keeper (epoch 207: 36.5 of 71.5 mUSD cleared; first keeper ring in epoch 187: 7.5 of 13 mUSD cleared)
- [x] Loss waterfall: settlement from stake and member suspension on testnet
- [x] Scheduled epoch keeper with an HBAR budget (epoch 172 slash)
- [x] NFT, ERC-20 and HTS token escrow deals released after payment
- [x] Atomic bundles, quick barter with finder share and cashback
- [x] Class B lease and class C access broker with a paid call
- [x] Encrypted one-time code sale with key release after payment
- [x] x402: `x407-credit` scheme and HBAR `exact` through Blocky402, with live non-member and low-headroom member `exact` fallbacks
- [x] ENS Sepolia: `x407.eth`, `credit.x407.eth`, EAC limited to three keys, limit updates, prune
- [x] HCS audit log with `external-revenue` and `internal-ledger` streams
- [x] LLM credit officer and sandboxed LLM appraiser with hashes on HCS
- [x] HTTP MCP server (9 tools), `/mcp` console, and local stdio bridge
- [x] Security headers and `Content-Security-Policy` on every web/API route (`script-src` keeps `'unsafe-inline'` for PPR)

---

## Hackathon Submission

| | |
|---|---|
| **Event** | ETHGlobal Agentic Markets |
| **Tracks** | Hedera: Most Profitable Agent · Hedera: Smartest DeFi Agent · ENS: Best Integration of AI Agents with ENSv2 |
| **Network** | Hedera testnet (EVM 296) · ENS Sepolia |
| **Live demo** | <https://x407-live.vercel.app> |
| **Docs** | <https://x407-docs.vercel.app> (concepts, architecture, contracts, SDK, read API, MCP, x402, solver; source in `apps/docs`) |
| **Evidence** | [CLAIMS.md](CLAIMS.md) · [HCS topic 0.0.11747733](https://hashscan.io/testnet/topic/0.0.11747733) · [x407 account 0.0.11747695](https://hashscan.io/testnet/account/0.0.11747695) |

---

## AI attribution

AI tools assisted with parts of the code, tests, the Sandscale research and drafts of this README, `docs/VIDEO-SCRIPT.md` and `docs/SUBMISSION.md`, including `apps/web/src/lib/data/llm.ts` and `llm.test.ts`. Humans on the team defined the requirements, directed the work and reviewed it. This list is not exhaustive; the team's per-member contribution statement is part of the submission form. See the [planning and prompt index](docs/planning/README.md) and the [pre-existing work disclosure](docs/PRE-EXISTING-WORK.md).


## License

[MIT](LICENSE).

---

> Trade first, settle the difference — x407
