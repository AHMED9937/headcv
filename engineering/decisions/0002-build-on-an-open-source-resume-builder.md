# ADR 0002: Build HeadCV on an open-source resume builder instead of from scratch

- **Status:** accepted
- **Date:** 2026-08-17 (decision); recorded here on 2026-12-12
- **Deciders:** founder

> Recorded after the fact from `Doc/pack/decisions.md` (DEC-001), `THIRD-PARTY-NOTICES.md` and git history. The original record is the source; this copy puts it where developers look.

## Context and problem

The goal was a beginner-friendly resume SaaS in English and Arabic, shipped fast by a very small team. Building from scratch meant months of work on things users expect on day one: a live preview, right-to-left layout, PDF export, templates and a dashboard. An MIT-licensed open-source resume builder already had all of these.

## Decision drivers

- Time to a first version users can try
- Running cost and operations work for one small team
- A proven, secure base (accounts, storage, exports)
- A license that allows a commercial product

## Options considered

1. A new Nx monorepo with Next.js and NestJS
2. A new Nx monorepo with Next.js only
3. Fork the open-source resume builder at tag `v5.1.6` and adapt it

## Decision

Chosen option: **3, fork and adapt**, because it gave the fastest path to a usable product at the lowest cost, on a base that already had the hard features and a permissive MIT license.

## Consequences

- Good, because the product shipped on a mature codebase with tests, PDF templates, accounts and self-hosting.
- Good, because MIT allows a closed, commercial product, as long as the license and notices are kept (`LICENSE`, `THIRD-PARTY-NOTICES.md`).
- Bad, because the stack is the fork's (Vite, Hono, oRPC, Drizzle, Better Auth), not the one first planned (Next.js, NestJS, Prisma, Clerk).
- Bad, because some leftovers from the original project remain: template code names, about 53 unused translation catalogs, the `@headcv/import` package, the unused `ai_providers` table, and open-source wording in some public pages.
- We must keep the original license text and copyright notices in every distribution.

## More information

- `Doc/pack/decisions.md` (DEC-001): the full comparison and scaling notes
- `THIRD-PARTY-NOTICES.md`: license and fork details
- [ADR 0003](0003-bring-ai-features-back.md): the fork first removed AI, then brought it back
