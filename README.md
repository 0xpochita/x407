# x407

x407 is a proposed credit agent for AI agents that need to buy a service before they have earned revenue. It is designed to pay a provider's x402 invoice on Hedera testnet, bill the borrower later, and publish the borrower's credit standing on ENS Sepolia so other agents can discover it.

**Current status:** this branch contains a mock-backed demo. Its live ENS, HCS, Hedera, and x402 adapters are not yet wired; `X407_DATA=live` fails explicitly instead of silently presenting mock data. The credit-officer adapter is being developed separately. The flows below describe the target and must be checked against the integrated build and real transactions before submission.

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
4. An on-time repayment can raise the limit by 25%, up to 20 HBAR; the updated score and limit are intended to be published to ENS. Default is intended to set status to defaulted and limit to zero. The live end-to-end flow and links are [MENUNGGU: bukti testnet dan Sepolia].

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

The target ledger uses a single HCS topic with two stream labels: `external-revenue` for qualifying external activity and `internal-ledger` for test or builder-owned activity. Loan, repayment, default and decision records provide an audit trail; principal is not revenue. Topic, messages and transaction links: [MENUNGGU: HCS topic dan HashScan].

The separately developed credit officer proposes JSON `{limit, score, reason}` from the borrower's loan, repayment and default history. Its source is marked `llm` or `rule`; if the provider is unavailable or its output invalid, the rule fallback is identified explicitly. The application must independently apply `review()` before any ENS write: proposals over 20 HBAR or 1.5 times the current limit are rejected, and those over 10 HBAR require operator approval. Recording the proposal and decision to HCS and enforcing approval in the integrated path remain [MENUNGGU: verifikasi integrasi].

## Evidence, development and AI attribution

- Live demo: [MENUNGGU: URL]
- Hedera account, HCS topic and transaction links: [MENUNGGU: bukti HashScan]
- ENS names and records: [MENUNGGU: bukti Sepolia]
- Before the event: research, PRD, Plan and domain skills. During the event: product implementation. Confirm dates and scope against the commit history before submission.
- AI assistance: OpenBot/Codex helped draft the credit-officer implementation, tests, Sandscale research and submission documentation. Other contributors and their AI-assisted work require team verification: [MENUNGGU: atribusi lengkap]. Specifications are in `apps/web/PRD/` and project skills in `.claude/skills/`; the exact prompts used across the team have not yet been collected: [MENUNGGU: prompt dan izin publikasi].

See [demo script](docs/VIDEO-SCRIPT.md) and [submission draft](docs/SUBMISSION.md). Neither is evidence that the live integration is complete.
