<!--
Title format: type(scope): what changes, e.g. feat(billing): limit the free plan to one resume
Guide: engineering/foundation/workflow.md
-->

## What

<!-- What changes, for users or for developers. A short paragraph or a few bullets. -->

## Why

<!-- The problem this solves. Link the issue, plan or earlier PR. If this is part of a stack, give the merge order. -->

## How

<!-- The approach. What you reused. Where a reviewer should start reading. -->

## Security

<!-- For every user-scoped endpoint: signed out → 401, someone else's data → 403/404, too many requests → 429.
     Write "No new or changed endpoints." if that is true. -->

## Proof

<!-- Tests you added or changed, the `pnpm ci:local` result, and for UI changes, screenshots in English and Arabic. -->

## Checklist

<!-- Tick what you did. Delete the lines that do not apply. -->

- [ ] One focused change; any follow-up work is noted, not added here
- [ ] Tests added or updated in this PR
- [ ] `pnpm ci:local` passes
- [ ] UI text: ran `pnpm lingui:extract` and translated the Arabic in `ar-SA.po`
- [ ] New env var: added to `packages/env/src/server.ts`, `turbo.json` `globalEnv`, `.env.example` and Vercel
- [ ] Database change: ran `pnpm db:generate`, read the SQL, and committed `migrations/`
- [ ] Docs updated in this PR, or no docs describe this
