---
name: ens-building-with-ai
description: Condensed "Building with AI" guidance from the ENS docs - llms.txt / llms-full.txt plain-text docs, the Context7 MCP server, community ENS MCP servers, the ENS CLI's MCP/skills modes, and tips for getting correct ENSv2 code. Use when you need fresh ENS documentation context, want to look up an ENS contract/ENSIP detail not covered by the other ens skills, or are wiring ENS docs into a RAG pipeline or MCP setup.
---

# Building with AI (ENS docs), condensed

## Plain-text docs (preferred lookup)
| URL | Content |
|---|---|
| https://docs.ens.domains/llms.txt | Concise index of every docs page with a one-line summary |
| https://docs.ens.domains/llms-full.txt | Full docs in one plain-text file (about 1.8 MB) |

How to use them:
- Fetch `llms.txt` to find the right page, then grep `llms-full.txt` for its heading (`## ENSIP-26: Agent Text Records`, `## Permissioned Resolver`, `## Enhanced Access Control`, `## Issuing Subnames in ENSv2`, ...). Do not load the whole file into context.
- Docs pages are JS-rendered HTML. `llms-full.txt` holds the MDX source, which is better for exact formats.
- Gap: values rendered by components are **not** in `llms-full.txt`. For example, the deployment address tables (`<ENSv2Deployments chain="sepolia" />`) are missing. Fetch https://docs.ens.domains/learn/deployments as HTML for addresses.

## MCP servers
- **Context7** (recommended by the ENS docs): `npx -y @upstash/context7-mcp`. Add "use context7" (optionally "for ensdomains/docs") to a prompt to pull current ENS docs.
- Community servers, independently maintained (check their own docs):
  - Ethereum MCP: https://github.com/gskril/ethereum-mcp (EVM tools incl. ENS resolution, ABI parsing)
  - ENS MCP by Namespace: https://github.com/thenamespace/ens-mcp (names, subnames, ownership, profiles, pricing, availability, history)
- ENS CLI (experimental, no license file): `ens --mcp` runs it as an MCP stdio server, `ens mcp add` registers it, `ens skills add` generates skill files, `ens --llms` prints the command manifest. See the `ens-cli` skill.

## Tips from the docs
1. Use `/llms-full.txt` for comprehensive context.
2. Name the stack (viem, ethers.js, ENSjs) to get matching examples. x407 uses viem.
3. Check ENSv2 readiness (https://docs.ens.domains/web/ensv2-readiness). Minimums: viem >= 2.35.0, ethers >= 6.17.0, ENSjs >= 4.2.3 for reads, ENSjs >= 5.2.5 for v2 writes.

## Ready-made skills
The ENS docs do not publish ready-made agent skills or a license for them. The only skill generator is `ens skills add` from the unlicensed ens-cli repo. Summarize its output rather than copying it into the repo.

## Human help
ENS Developers Telegram: https://t.me/+GoQ4CQToUmg4MzZh

## Sources
- https://docs.ens.domains/building-with-ai
- https://docs.ens.domains/llms.txt
- https://docs.ens.domains/llms-full.txt
- https://docs.ens.domains/web/ensv2-readiness
- https://docs.ens.domains/learn/deployments
- https://github.com/ensdomains/ens-cli
