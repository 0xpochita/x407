# x407 Architecture

This document shows the runtime interactions across the x402 payment sequence, the timestamp-driven epoch state machine, and the off-chain/on-chain data flow.

## 1. Paid call sequence (`x402` → voucher → verify → settle)

In [`X407SchemeClient`](../packages/sdk/src/x402.ts), [`createSeller`](../apps/agents/src/seller.ts), and [`brokerCall`](../apps/web/src/lib/broker/broker.ts), a paid request separates **credit verification** from **on-chain registration** so buyers are not billed if an upstream sandbox call fails (`502`).

```mermaid
sequenceDiagram
  autonumber
  participant Client as "Agent / X407PaymentClient"
  participant Seller as "Seller / Class C Broker"
  participant Sandbox as "Sandscale Sandbox"
  participant Circle as "X407Circle (Hedera EVM 296)"
  participant HCS as "HCS Topic 0.0.11747733"

  Client->>Seller: GET /resource (no PAYMENT-SIGNATURE)
  Seller-->>Client: HTTP 402 + PAYMENT-REQUIRED (x407-credit, circle, asset, amount)
  Client->>Circle: Read token(), isMember(), headroom(), edge()
  Client->>Client: Sign cumulative EIP-712 Voucher (chainId 296)
  Client->>Seller: Retry GET /resource + PAYMENT-SIGNATURE
  Seller->>Seller: Lock inFlight voucher + reserve quota slot
  Seller->>Circle: verifyCredit() via checkCircleVoucher()
  Circle-->>Seller: Valid signature, Open phase, headroom OK
  Seller->>Sandbox: proxyCall() with --max-redirs 0 and UPSTREAM_SECRET
  Sandbox-->>Seller: HTTP 200 + hashed input/output
  Seller->>Circle: registerVoucher(v, sig) via settleCredit()
  Circle-->>Seller: Receipt status 0x1 + VoucherRegistered
  Seller->>HCS: Publish access / audit record
  Seller-->>Client: HTTP 200 + PAYMENT-RESPONSE
```

## 2. Epoch state machine

Time comes exclusively from `block.timestamp` in [`X407Circle.phaseOf`](../packages/contracts/src/X407Circle.sol#L274-L283). No keeper transaction is needed to advance phases. On the deployed circle (`0xa9bd…0f87`), `epochLength = 300 s`, `clearingWindow = 180 s`, and `paymentWindow = 180 s`.

```mermaid
stateDiagram-v2
  [*] --> NotStarted: "t < epochStart"
  NotStarted --> Open: "t >= epochStart (300 s)"
  Open --> Open: "registerVoucher / commitBundle / lockAsset"
  Open --> Clearing: "t >= epochStart + 300 s (180 s)"
  Clearing --> Clearing: "clearCycle (2..8 distinct members, feeBps to reserve)"
  Clearing --> Payment: "t >= epochStart + 480 s (180 s)"
  Payment --> Payment: "settle (cash transfer, raises settledHistory)"
  Payment --> Final: "t >= epochStart + 660 s"
  Final --> Final: "settle (late cash) or settleFromStake (stake -> reserve -> lossOf, debtor Suspended)"
```

## 3. Data flow across contracts, HCS, ENS, solver, keeper, and sandbox

```mermaid
flowchart LR
  subgraph Agents["Agents & Clients"]
    SDK["@x407/sdk (X407PaymentClient, barter)"]
    MCP["AI Agent (9 MCP tools at /api/mcp)"]
  end

  subgraph Web["Next.js App (apps/web)"]
    X402["/api/x402/* (verify, settle, headroom)"]
    CAPI["/api/circle/* (board, bundles, epochs)"]
    CRON["/api/cron/epoch (CRON_SECRET + budgetWei)"]
    BROKER["/api/broker/* & /api/appraisals"]
  end

  subgraph Sandbox["Isolated Compute"]
    SS["Sandscale Sandbox (hashed I/O)"]
  end

  subgraph Hedera["Hedera Testnet (Chain 296 + HCS)"]
    CIRCLE["X407Circle / X407Bundles / AssetEscrow / X407Deals / OwnershipEscrow"]
    TOPIC["HCS Topic 0.0.11747733"]
    MIRROR["Hedera Mirror Node"]
  end

  subgraph Sepolia["Ethereum Sepolia"]
    ENS["ENSv2 credit.x407.eth (CreditResolver + EAC)"]
  end

  subgraph OffchainWorkers["Open Solvers & Scheduler"]
    SOLVER["@x407/solver (cycles.ts + run.ts)"]
    GHA["GitHub Actions epoch-keeper.yml (5 min)"]
  end

  SDK -->|x407-credit 402| X402
  SDK -->|MCP JSON-RPC| MCP
  X402 -->|registerVoucher| CIRCLE
  CAPI -->|read state / relay bundle| CIRCLE
  CAPI -->|signed board & delivery records| TOPIC
  BROKER -->|appraiseRule / proxyCall| SS
  SS -->|inputHash & outputHash| TOPIC
  GHA -->|Bearer CRON_SECRET| CRON
  CRON -->|runOnce| SOLVER
  SOLVER -->|clearCycle / settleFromStake| CIRCLE
  CRON -->|logCircleEvents| TOPIC
  CRON -->|syncCircleEns| ENS
  TOPIC -->|ordered replay| MIRROR
  MIRROR -->|ledger & board state| CAPI
  ENS -->|checkCredit| SDK
```
