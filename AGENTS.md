# AGENTS.md

pnpm monorepo. Package manager: **pnpm only** (no npm/yarn).

## Layout

- `apps/web` — Next.js app (`@x407/web`), App Router, TypeScript, Tailwind. See `apps/web/AGENTS.md` for Next.js-specific rules.
- `packages/*` — shared packages (create when needed, name `@x407/<name>`).

## Commands (run from repo root)

- `pnpm install` — install all workspaces
- `pnpm dev` — run web dev server
- `pnpm build` — build all workspaces
- `pnpm lint` — lint all workspaces
- `pnpm --filter @x407/web add <pkg>` — add dependency to one workspace

## Rules

- Add deps to the workspace that uses them, not the root.
- Shared code goes in `packages/*`, consumed via `"@x407/<name>": "workspace:*"`.
- Run `pnpm lint` and `pnpm build` before committing.

## Integration work

Start with `apps/web/PRD/Plan.md` section 0 ("Mulai di sini"), then the workstream you own. `apps/web/PRD/PRD.md` defines behavior.

## Skills (read before touching Hedera or ENS code)

Project skills live in `.claude/skills/<name>/SKILL.md`. Each one is condensed from the official docs and lists its sources. Before writing or reviewing code in one of these areas, open the matching skill and follow it. If a skill marks something "(verify)", check the linked source before relying on it. If the area you are working on has no skill yet, write one first from official docs only (`.claude/skills/<name>/SKILL.md` with `name`, `description`, a `## Sources` list, and "(verify)" on anything unconfirmed) and add it to the table below in the same PR.

| Task | Skill |
|---|---|
| Hedera client, keys, HBAR transfers, receipts, transaction IDs, HashScan links | `hedera-sdk-js` |
| HCS topics, logging decisions, message size/chunking, replaying the ledger | `hedera-consensus-service` |
| Balances, transaction lookups, topic messages, verifying a repayment landed | `hedera-mirror-node` |
| HTS tokens, association, atomic swaps, scheduled transactions for barter | `hedera-tokens-scheduled` |
| ENS record keys and encoding: ENSIP-25, 26, 28, 31, ERC-7930, text vs data records | `ens-agent-records` |
| ENSv2 registries, resolvers, subnames, Enhanced Access Control, pruning, Sepolia addresses | `ensv2` |
| Registering names, creating subnames, setting records from a shell | `ens-cli` |
| Fresh ENS docs context (llms.txt, MCP servers) | `ens-building-with-ai` |
| x407 business rules, ENS keys, HCS schema, API list, mock-to-live contract | `x407-domain` |
| x402 payments on Hedera, Blocky402 facilitator, paying on a borrower's behalf | `hedera-x402-payments` |
| Hedera Agent Kit tools and when to use them instead of the SDK | `hedera-agent-kit` |
| ERC-8004 registration on Hedera testnet, JSON-RPC relay, HCS-14 UAID | `hedera-agent-identity` |
| Borrower subname setup, onboarding, credit updates and pruning on Sepolia | `ens-subname-lifecycle` |
| Reading ENS with viem: clients, batching, normalization, caching | `ens-viem-reads` |
| Discovering and verifying agents via ENS, `checkCredit(name)` contract | `ens-agent-discovery` |

Key facts from the skills that affect x407:

- New Hedera code imports `@hiero-ledger/sdk` (same class names as `@hashgraph/sdk`). Read balances from the mirror node; `AccountBalanceQuery` no longer works.
- Give the `credit.x407.eth` subtree its own resolver instance. Delegated record keys apply to every name on that resolver.
- Only x407 accounts write records on the shared credit resolver; borrowers submit offer/want and x407 writes them.
- Hedera testnet EVM chain ID is 296 (RPC `https://testnet.hashio.io/api`, development only). Blocky402 testnet facilitator: `https://api.testnet.blocky402.com`.
- Start every Hedera or ENS task with `x407-domain`, then the specific skill.
- Keys and secrets come from environment variables only. Never commit them or paste them into a skill.

## Hooks & CI

- Husky `pre-commit` runs `pnpm lint`; `commit-msg` runs `scripts/check-commit-msg.sh` (Conventional Commits, no AI/agent mentions). Don't bypass with `--no-verify`.
- GitHub Actions (`.github/workflows/ci.yml`) runs install → lint → build, and a `commit-policy` job that re-checks every commit message plus PR title/body with the same script, on push to `main` and PRs.
- `.claude/settings.json` turns off commit/PR attribution for everyone using the repo; `CLAUDE.md` imports this file.
- Deploy: Vercel Git integration (root directory `apps/web`). Preview per PR, production on `main`.

## Commits

- Conventional Commits: `feat:`, `fix:`, `chore:`, `docs:`, `refactor:`.
- Never mention Claude, AI, or any agent in commit messages, PR titles/bodies, or trailers. No `Co-Authored-By` agent lines, no "Generated with" footers.
- Author and committer must be a human team member. Never commit as "Claude" or any AI, agent, or bot identity; check `git config user.name` and `git config user.email` before the first commit in a new clone or worktree.
