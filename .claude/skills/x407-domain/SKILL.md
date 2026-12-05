---
name: x407-domain
description: x407 business rules and data contracts - credit decision rules, anti-wash rules, fee and epoch economics, ENS record keys, HCS message schema, API endpoints, and the mock-to-live data contract used by the frontend. Use before writing any x407 backend, API route, ENS write, HCS log, or when changing types in apps/web/src/lib/mock.ts.
---

# x407 domain rules

Source of truth: `apps/web/PRD/PRD.md` (requirement IDs like F2.3) and `apps/web/PRD/Plan.md`. This skill is the short version. If they disagree, the PRD wins.

## What x407 does

1. Pays x402 invoices in HBAR on behalf of a borrower agent, straight to the provider's `payTo`. Never sends funds to the borrower (F2.8).
2. Bills principal + flat fee at epoch close; the bill is a 402 response (F3.2).
3. Publishes each borrower's limit, score and status as ENS records under `credit.x407.eth` (F1.3, F5).
4. Logs every decision and transaction to one HCS topic (F2.7, F9.1).

## Credit decision (already implemented: `decide()` in `apps/web/src/lib/credit.ts`)

Reject the loan when any of these hold, in this order:

| Check | Reason string |
|---|---|
| `credit.status` is not `active` | `credit.status = <status>` |
| amount ≤ 0 | `Amount must be greater than 0` |
| amount > 20 HBAR | `Exceeds the 20 HBAR principal cap` |
| open debt + amount > `credit.limit` | `Open debt ... exceeds credit.limit ...` |
| provider unknown | `Unknown provider` |
| provider is the borrower or on the borrower's team | `Anti-wash: provider is on the borrower's team` |
| provider is an x407 agent | `Anti-wash: provider is an x407 agent` |

Read `credit.limit` and `credit.status` from ENS at request time, never from a cache built at deploy time (F2.2, N5). Log every rejection as a `decision` HCS message with the reason.

## Limit proposals (implemented: `review()`)

- LLM output must be JSON `{limit, score, reason}` (F7.1).
- `rejected` if proposed limit > 20 or > 1.5 × current limit.
- `needs-approval` if proposed limit > 10.
- otherwise `auto`. Every outcome is logged as `decision`.

## Economics

| Item | Value |
|---|---|
| Fee per loan | 1 HBAR (1.5 in conserve mode when balance < 20 HBAR) |
| Max principal per borrower | 20 HBAR |
| Starting limit | 5 HBAR |
| Limit after on-time repayment | +25%, capped at 20 |
| Barter fee | 0.5 HBAR from each party |

Margin = external fees − input costs (x402 purchases + HCS/tx fees) − default losses (`margin()`). Only fees paid by other teams' accounts, verified on the mirror node, count as revenue (F3.4). The TEST agent writes only to `internal-ledger` (F9.2). Builder-paid LLM costs are not agent inputs (F8.3).

## Default

Unpaid bill after the epoch deadline: `credit.status = defaulted`, `credit.limit = 0`, log `default` with the loss, prune the subname (F4).

## ENS records

| Name | Key | Written by |
|---|---|---|
| `agent.credit.x407.eth` | `agent-context`, `agent-endpoint[web]`, `agent-endpoint[mcp]` (only when the MCP server is live), `hedera.account`, `agent-registration[<registry>][<agentId>]` | owner |
| `<label>.credit.x407.eth` | `credit.limit` (HBAR number), `credit.score` (0–100), `credit.status` (`active` \| `defaulted`) | x407 via EAC |
| `<label>.credit.x407.eth` | `hedera.account`, `agent-endpoint[web]`, `x407.offer`, `x407.want` | x407 owner account, on the borrower's behalf |
| `<label>.credit.x407.eth` | `x407.circle.limit` (circle credit limit, mUSD token units with 6 decimals, as a string), `x407.circle.status` (`Active` \| `Suspended`) | x407 owner account, written by the keeper for circle members |

`x407.offer` / `x407.want` value: compact JSON `{"kind":"service|hts-ft|hts-nft","title":"…","token":"0.0.x","amount":5,"priceHbar":2,"endpoint":"https://…"}`, target ≤ 300 characters. The credit subtree must have its own resolver (see `ensv2`). On that shared resolver a key grant to one borrower would let it overwrite every borrower's record, so only x407 accounts write there; borrowers submit offer/want and x407 writes them after checking the borrower's signature (see `ens-subname-lifecycle`). Key formats for ENSIP records: see `ens-agent-records`.

## HCS message schema (one topic, every message has `stream`)

```json
{
  "v": 1,
  "type": "register | loan | repay | default | score | decision | offer | barter-propose | barter-executed | barter-expired",
  "stream": "external-revenue | internal-ledger",
  "epoch": 3,
  "borrower": { "label": "nimbus", "account": "0.0.1234", "team": "Team A" },
  "provider": { "account": "0.0.5678", "team": "Team B" },
  "amountTinybar": 500000000,
  "feeTinybar": 100000000,
  "invoiceId": "…",
  "txId": "0.0.x@…",
  "reason": "…",
  "ts": "2026-12-05T10:00:00Z"
}
```

- `provider` only on `loan`; `feeTinybar` on `repay` and `barter-executed`; `reason` on `decision` and rejections.
- `loan` carries `origin`: `direct` | `marketplace` | `barter-gap`.
- `barter-*` carries `legs` (`{from, to, kind, token, amount, revenue}`) and `scheduleId`. Asset legs `revenue: false`, fee legs `revenue: true`.
- Amounts are tinybar on chain and HBAR in the UI (1 HBAR = 100,000,000 tinybar).

## API (Next.js route handlers, prefix `/api`)

`POST /api/credit/register`, `POST /api/credit/pay`, `GET /api/credit/bill/[label]` (402), `POST /api/epoch/close`, `POST /api/decision/[id]/approve`, `GET /api/market/listings`, `GET /api/market/matches`, `POST /api/barter/propose`, `GET /api/barter/[id]`, and the existing `GET /api/agents`, `GET /api/agents/[label]`. Operator endpoints need an operator token. Each invoice ID is paid once (N3).

## Frontend data contract

- Types `Agent`, `Listing`, `LedgerEntry`, `Decision` in `apps/web/src/lib/mock.ts` are the contract. Keep their shape; tell the frontend owner before changing it.
- Live data goes through `apps/web/src/lib/data/` returning the same types (`getSnapshot()`), selected by `X407_DATA=mock|live`.
- Every number shown in the UI must trace to a HashScan transaction or an HCS message (N4).
- Run `pnpm --filter @x407/web test` after touching `lib/credit.ts`.
