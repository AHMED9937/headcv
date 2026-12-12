# ADR 0007: Database migrations run automatically on deploy and only add

- **Status:** accepted
- **Date:** 2026-09-25 (production build migrations); recorded here on 2026-12-12
- **Deciders:** founder

> Recorded after the fact from `tooling/vercel-build.mjs`, `apps/server/src/startup/checks.ts` and commits `8ce33dce5` and `c541389c4`.

## Context and problem

Schema changes are made in `packages/db/src/schema/*` and turned into SQL files in `migrations/` by Drizzle Kit (`pnpm db:generate`). Someone has to apply them. If people apply them by hand, a deploy can go out with code that expects a column that is not there yet. On Vercel there is no long-running server to run them at start, and the old version keeps serving traffic while the new one goes live.

## Decision drivers

- No manual step between merge and a working production
- A failed migration must not take the site down
- Old and new code run side by side for a short time during every deploy

## Options considered

1. Apply migrations by hand before or after each deploy
2. Apply them automatically: at server start for Node (Docker, local), and in the build for Vercel
3. Apply them automatically, and allow any change, including drops and renames

## Decision

Chosen option: **2, automatic, and changes only add**, because it removes the manual step, a failed migration fails the build and leaves the old version live, and additive changes are safe while old code is still running.

## Consequences

- Good, because merging to `main` is enough to update the production schema.
- Good, because a broken migration stops the deploy instead of breaking the live site.
- Bad, because removing or renaming a column takes two releases: first add the new one and move the code over ("expand"), then remove the old one later ("contract").
- Preview deployments migrate only when `MIGRATE_PREVIEW_DATABASE=true`. That flag is safe only because each preview has its own Neon branch; without branching, a preview's `DATABASE_URL` would be the production database.
- Never edit a migration that has been merged. Fix forward with a new one.
- `drizzle-kit` does not read `.env`. Run it locally with `npx @dotenvx/dotenvx run -f .env -- pnpm db:generate` (see [setup](../foundation/setup.md)).
