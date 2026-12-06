# Specification, prompt and planning index

This index describes what is available and what still needs to be collected. It is not a claim that all original project prompts and planning artifacts have been published.

| Artifact | Location | Status |
|---|---|---|
| Product requirements and integration plan | [PRD](../../apps/web/PRD/PRD.md), [Plan](../../apps/web/PRD/Plan.md) | In repository; Git first records both in `abcc98a`. |
| Project and web instructions | [AGENTS.md](../../AGENTS.md), [web instructions](../../apps/web/AGENTS.md) | In repository; project rules and Next.js guidance. |
| Domain and integration skills | [`.claude/skills/`](../../.claude/skills/) | In repository; each skill's `SKILL.md` lists its sources. |
| Credit-officer system prompt | [`llm.ts`](../../apps/web/src/lib/data/llm.ts) | Actual runtime prompt embedded in the request body. |
| Team task briefs and development prompts | [Task brief summary](TEAM-BRIEF.md) | Reconstructed summary, not a verbatim or complete transcript; originals and publication permission [MENUNGGU]. |
| Pre-event research, design and planning | [Planning notes](vault/), [Disclosure](../PRE-EXISTING-WORK.md) | Cleaned public copy of the vault (research, design, plans); session logs, backlog and team notes were removed. |
| Other AI prompts, specs and assets | [MENUNGGU: inventaris tim] | Obtain and review for secrets/private data before inclusion. |

The team must inventory every relevant artifact and ensure its permitted publication before submission; this index does not replace that work.

## Skill files in this checkout

- [x407 domain](../../.claude/skills/x407-domain/SKILL.md)
- [Hedera SDK](../../.claude/skills/hedera-sdk-js/SKILL.md), [HCS](../../.claude/skills/hedera-consensus-service/SKILL.md), [mirror node](../../.claude/skills/hedera-mirror-node/SKILL.md), [tokens and scheduled transactions](../../.claude/skills/hedera-tokens-scheduled/SKILL.md), [x402](../../.claude/skills/hedera-x402-payments/SKILL.md), [agent identity](../../.claude/skills/hedera-agent-identity/SKILL.md), [agent kit](../../.claude/skills/hedera-agent-kit/SKILL.md)
- [ENS records](../../.claude/skills/ens-agent-records/SKILL.md), [ENSv2](../../.claude/skills/ensv2/SKILL.md), [ENS CLI](../../.claude/skills/ens-cli/SKILL.md), [subname lifecycle](../../.claude/skills/ens-subname-lifecycle/SKILL.md), [viem reads](../../.claude/skills/ens-viem-reads/SKILL.md), [agent discovery](../../.claude/skills/ens-agent-discovery/SKILL.md), [building with AI](../../.claude/skills/ens-building-with-ai/SKILL.md)
