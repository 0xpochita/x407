# x407

x407 is a proposed credit agent for AI agents that need to buy a service before they have earned revenue. It is designed to pay a provider's x402 invoice on Hedera testnet, bill the borrower later, and publish the borrower's credit standing on ENS Sepolia so other agents can discover it.

**Current status:** the demo supports mock data and live adapters are being integrated. Credit-officer and Hedera adapter code are present, but end-to-end live operation, deployment and HCS evidence are [MENUNGGU: verifikasi integrasi]. The flows below describe the target and must be checked against real transactions before submission.

## Architecture

```mermaid
flowchart LR
  B[Borrower agent] -->|x402 invoice| X[x407 credit agent]
  X -->|read credit at request time| E[ENS Sepolia]
  X -->|pay provider| P[Provider agent]
  X -->|decisions and transactions| H[Hedera HCS]
  X -->|reviewed credit updates| E
  B -->|repay principal and fee| X
  H --> D[Ledger and dashboard]
  E --> D
  L[Credit officer] -->|proposal| X
```

### Credit lifecycle

1. A borrower submits a provider's x402 invoice. x407 reads the current ENS limit and status, checks outstanding debt, the principal cap, and anti-wash rules.
2. If approved, x407 pays the provider, never the borrower, and records the loan. A reseller route is the planned fallback if payment on behalf is unavailable.
3. At epoch close, the borrower is billed principal plus the fee. Repayment must be verified through the Hedera mirror node before being recorded as paid.
4. An on-time repayment can raise the limit by 25%, up to 20 HBAR; the updated score and limit are intended to be published to ENS. Default is intended to set status to defaulted and limit to zero. A testnet run with builder-owned accounts is listed under Evidence.

## Local setup

Requirements: Node.js, pnpm and Bun. From the repository root:

```sh
pnpm install
cp apps/web/.env.example apps/web/.env.local
pnpm dev
```

Open `http://localhost:3000`. The template defaults to mock mode; use testnet credentials only for an integrated live build. Keep `.env.local` private and never commit keys. Run `pnpm lint`, `pnpm build`, and `pnpm --filter @x407/web test` to check the project.

### Environment variables

These variables are in `apps/web/.env.example`; live services require the corresponding adapters to be wired.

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

`LLM_MODEL` is an optional override for the separately developed credit officer; confirm the model is available to the configured provider before use. Do not expose keys in client code, screenshots, prompts, or logs.

## Economics and anti-wash

The planned base fee is **1 HBAR per loan**, with an initial limit of **5 HBAR**, a **25%** increase after on-time repayment, and a maximum principal of **20 HBAR**. In conserve mode the fee is 1.5 HBAR. These are design parameters, not measured results. PRD §16 gives the break-even condition:

`fee ≥ risk-score cost + HCS/transaction costs + (probability of default × principal)`

The real service cost, default rate and measured margin are [MENUNGGU: data transaksi nyata]. Margin is external fees less external inputs, network costs and default losses. Builder-paid LLM costs do not count as agent inputs. No profit or prize outcome is claimed.

The intended checks reject a provider that is the borrower, belongs to the borrower's team, or belongs to the x407 team. x407 pays the provider directly, records the parties and reason for rejection, and treats builder-owned activity as internal rather than revenue. These controls reduce obvious wash activity; they do not prove independent ownership or prevent undisclosed affiliations. External revenue needs independent account and payment verification.

Known risk: one party can register two accounts and borrow to itself. x407 also refuses a provider that shares an endpoint host with the borrower, or that has transferred HBAR to or from it (mirror node, both directions). These checks are easy to avoid with separate hosts and funding, and do not prove the two parties are independent.

## HCS ledger and AI credit officer

The target ledger uses a single HCS topic with two stream labels: `external-revenue` for qualifying external activity and `internal-ledger` for test or builder-owned activity. Loan, repayment, default and decision records provide an audit trail; principal is not revenue. Topic and transaction links are listed under Evidence.

The credit officer proposes JSON `{limit, score, reason}` from the borrower's loan, repayment and default history. Its source is marked `llm` or `rule`; if the provider is unavailable or its output invalid, the rule fallback is identified explicitly. The engine applies `review()` before any ENS write and records each proposal and verdict to HCS; see the testnet run under Evidence. Operator approval has been tested only with in-memory adapters.

## How the agent makes its decisions

For a payment, `decide()` checks status, positive amount, the 20 HBAR cap, outstanding debt against the current limit, and whether the provider is known and independent of the borrower and x407. The engine also checks overdue bills and linked-party signals. A rejection is intended to be published as an HCS `decision`; successful loans are recorded as `loan` messages. These heuristics do not prove parties are independent.

For a limit change, the credit officer reads HCS history and proposes a validated limit, score and reason. The engine checks for a new repayment before a raise and independently applies `review()`: `rejected` above 20 HBAR or 1.5× the current limit, `needs-approval` above 10 HBAR, otherwise `auto`. Only `auto` applies immediately; operator approval rechecks guardrails against the current ENS limit. The engine publishes the proposal and review as a `decision`. Live publication remains [MENUNGGU: verifikasi HCS dan ENS].

Adaptive pricing is being developed: the intended policy reads the live x407 HBAR balance and uses a 1.5 HBAR fee in conserve mode when the balance is below 20 HBAR, otherwise 1 HBAR. A corresponding HCS decision record is intended, but balance-driven pricing and its logging are [MENUNGGU: implementasi dan bukti live].

## AI attribution

AI tools assisted with `apps/web/src/lib/data/llm.ts` and `llm.test.ts`, the Sandscale spike and research, and drafts of this README and `docs/VIDEO-SCRIPT.md` and `docs/SUBMISSION.md`. Other AI-assisted code, assets and contributions are [MENUNGGU: audit tim]. Human work documented so far includes defining requirements and directing and reviewing work; specific design, implementation, test and editing contributions require team confirmation [MENUNGGU: kontribusi manusia terverifikasi]. This list is incomplete. See the [planning and prompt index](docs/planning/README.md) and [pre-existing work disclosure](docs/PRE-EXISTING-WORK.md); missing original prompts and private artifacts require review and inclusion where appropriate.

## Evidence and development

### Testnet run, 5 December 2026

Both borrowers and the provider below are builder-owned test accounts, so every message is `internal-ledger`. None of this is revenue or an independent user.

- x407 account [0.0.11747695](https://hashscan.io/testnet/account/0.0.11747695), HCS topic [0.0.11747733](https://hashscan.io/testnet/topic/0.0.11747733) (messages 3 to 15 are this run).
- Registration on ENS Sepolia: `borrower` [credit keys](https://sepolia.etherscan.io/tx/0x97fcb40c286bb86e3a8f982918b617941699bf85e0cae4bb9640b882dde365c4), [profile](https://sepolia.etherscan.io/tx/0x118a21c06d8ca811288c4802479180044809adfcc910ba9f61bd1385fb3588b1); `provider` [credit keys](https://sepolia.etherscan.io/tx/0xe9cbf65dd671c8b0d53bcfadc3b4886f7e145a494f1844fb4f149d628d99a89a); `test` [credit keys](https://sepolia.etherscan.io/tx/0xc77e99e34797714aae1e51f825e319cea3975191b1b97fe8bb921f703718c355).
- A 4 HBAR request was refused against the ENS limit of 3 (HCS message 6).
- Loans paid to the provider over x402 (Blocky402): [0.1 HBAR](https://hashscan.io/testnet/transaction/0.0.7162784@1796485693.971451645), [0.05 HBAR](https://hashscan.io/testnet/transaction/0.0.7162784@1796485707.341221369).
- Repayment of 1.6 HBAR (0.1 principal, 1.5 conserve-mode fee): [transfer](https://hashscan.io/testnet/transaction/0.0.11747707@1796485718.403130079). The borrower had been topped up first from another test account: [1.2 HBAR](https://hashscan.io/testnet/transaction/0.0.11747706@1796485715.774488733).
- AI credit officer proposed 4; conserve mode capped the raise at 10%, so the ENS limit moved from 3 to 3.3 and score from 50 to 55: [ENS update](https://sepolia.etherscan.io/tx/0xdca59db56227ce18d23c55d78864e3d12c3c9ed593e5dd4a85f89d5def19cc00) (HCS messages 12 and 13).
- Forced default of the `test` borrower (HCS message 14), then its name was removed: [prune](https://sepolia.etherscan.io/tx/0xf3b59817c578632191715d5b7534662e98931dcd115ab1c7c5d29009f2d5bc66). Its next request was refused (message 15).
- Operator approval threshold (limit above 10 HBAR): verified in tests, not triggered live.
- Not exercised on testnet: barter, and the buttons in the web console (the run used the HTTP API).

- Live demo: [MENUNGGU: URL]
- Hedera and ENS evidence: see the testnet run above.
- The vault identifies 3 December research and early design; PRD, Plan, skills and mock UI first appear in this repository's 5 December history. Creation time can precede a commit; see the disclosure for evidence and open questions.

See [demo script](docs/VIDEO-SCRIPT.md) and [submission draft](docs/SUBMISSION.md). Neither is evidence that the live integration is complete.
