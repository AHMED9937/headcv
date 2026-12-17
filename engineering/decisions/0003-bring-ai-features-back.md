# ADR 0003: Bring the AI and MCP features back after the "no AI" first version

- **Status:** accepted
- **Date:** 2026-09-16 (code); recorded here on 2026-12-12
- **Deciders:** founder

> Recorded after the fact. The facts below come from git history and the repo. **The reasons below are inferred from the repo.** On 2026-12-17 the founder confirmed there is no written record of the reasons, so they stay inferred.

## Context and problem

The v1 plan set "no AI; rules and curated content only" as its boundary (`Doc/pack/history/implementation-plan.md`). On 2026-08-20 commit `a3c2c1b72` removed the AI and MCP code that came with the fork, and kept it unchanged on the `archive/upstream-ai-mcp-v5.1.6` branch. On 2026-09-16 commit `88571cecf` brought `packages/ai` and `packages/mcp` back. Since then AI has grown into a core paid feature: import, field AI actions, the ATS Score, job match and the agent.

## Decision drivers (inferred)

- AI help is what users of resume builders now expect, and a reason to pay
- The removed code was working and tested, so restoring it was cheap
- A clear paid feature for the Pro plan

## Options considered

1. Keep v1 without AI, as planned
2. Restore the archived AI and MCP code and build on it
3. Write new AI features from scratch

## Decision

Chosen option: **2, restore and build on it**, because (inferred) it gave users AI help and a reason to upgrade, at the lowest cost.

## Consequences

- Good, because AI became the main Pro feature, gated in one place (`aiProcedure`).
- Bad, because AI calls cost money and can fail when the provider is busy. This led to the `AI_FALLBACK_MODEL` setting and to the free plan getting only one AI import.
- Bad, because some docs kept describing the "no AI" version for months. `THIRD-PARTY-NOTICES.md` was corrected on 2026-12-17 (decision D7 in the [docs inventory](../meta/docs-inventory.md)).
- Removing or re-adding AI again needs an explicit product decision and a new ADR.

## More information

- Commits `a3c2c1b72` (removal) and `88571cecf` (return)
- Branch `archive/upstream-ai-mcp-v5.1.6`: the code as it was removed
- AI track (Sprints 9 to 11) will document how the AI features work
