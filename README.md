# x407

x407 is a credit agent for AI agents, designed to pay providers on Hedera testnet and publish credit standing on ENS Sepolia. The current interface includes mock data; live integration requires verification.

```mermaid
flowchart LR
  B[Borrower] -->|invoice| X[x407]
  X -->|payment| P[Provider]
  X -->|decisions and transactions| H[HCS ledger]
  X -->|credit records| E[ENS Sepolia]
  H --> U[Dashboard]
  E --> U
```

Install pnpm and Bun, run `pnpm install`, then `pnpm dev`. See `apps/web/.env.example`; keep secrets in `apps/web/.env.local`. Checks: `pnpm lint`, `pnpm build`, `pnpm --filter @x407/web test`.

The intended base fee is 1 HBAR per loan, the initial limit is 5 HBAR, and on-time repayment increases it 25%, capped at 20 HBAR. Conserve mode raises the fee to 1.5 HBAR. Proposals above 10 HBAR need approval; above 20 HBAR or 1.5 times the current limit are rejected. The provider receives payment; providers on the borrower's team or x407 team are excluded to prevent wash activity.

Known risk: one party can register two accounts and borrow to itself. x407 refuses a provider that shares an endpoint host with the borrower, or that has transferred HBAR to or from it. These checks are easy to avoid with separate hosts and funding, and do not prove the two parties are independent.

HCS distinguishes `external-revenue` and `internal-ledger`. Only verified external fees count as revenue. Builder-paid LLM costs are not agent input costs. These are design rules, not proof of live execution.

- Hedera account, HCS topic and transactions: [MENUNGGU: bukti testnet]
- ENS names and records: [MENUNGGU: bukti Sepolia]
- Live deployment: [MENUNGGU: URL]
- AI tools and contributions: [MENUNGGU: verifikasi atribusi tim]
- Before the event: research and planning. During the event: implementation; verify the timeline against repository history before submission.
