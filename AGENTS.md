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

## Hooks & CI

- Husky `pre-commit` runs `pnpm lint`; `commit-msg` enforces Conventional Commits and blocks AI/agent mentions. Don't bypass with `--no-verify`.
- GitHub Actions (`.github/workflows/ci.yml`) runs install → lint → build on push to `main` and PRs.
- Deploy: Vercel Git integration (root directory `apps/web`). Preview per PR, production on `main`.

## Commits

- Conventional Commits: `feat:`, `fix:`, `chore:`, `docs:`, `refactor:`.
- Never mention Claude, AI, or any agent in commit messages, PR titles/bodies, or trailers. No `Co-Authored-By` agent lines, no "Generated with" footers.
