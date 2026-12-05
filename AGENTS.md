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

## Skills (read before touching Hedera or ENS code)

Project skills live in `.claude/skills/<name>/SKILL.md`. Each one is condensed from the official docs and lists its sources. Before writing or reviewing code in one of these areas, open the matching skill and follow it. If a skill marks something "(verify)", check the linked source before relying on it.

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

Key facts from the skills that affect x407:

- New Hedera code imports `@hiero-ledger/sdk` (same class names as `@hashgraph/sdk`). Read balances from the mirror node; `AccountBalanceQuery` no longer works.
- Give the `credit.x407.eth` subtree its own resolver instance. Delegated record keys apply to every name on that resolver.
- Keys and secrets come from environment variables only. Never commit them or paste them into a skill.

## Hooks & CI

- Husky `pre-commit` runs `pnpm lint`; `commit-msg` runs `scripts/check-commit-msg.sh` (Conventional Commits, no AI/agent mentions). Don't bypass with `--no-verify`.
- GitHub Actions (`.github/workflows/ci.yml`) runs install → lint → build, and a `commit-policy` job that re-checks every commit message plus PR title/body with the same script, on push to `main` and PRs.
- `.claude/settings.json` turns off commit/PR attribution for everyone using the repo; `CLAUDE.md` imports this file.
- Deploy: Vercel Git integration (root directory `apps/web`). Preview per PR, production on `main`.

## Commits

- Conventional Commits: `feat:`, `fix:`, `chore:`, `docs:`, `refactor:`.
- Never mention Claude, AI, or any agent in commit messages, PR titles/bodies, or trailers. No `Co-Authored-By` agent lines, no "Generated with" footers.
