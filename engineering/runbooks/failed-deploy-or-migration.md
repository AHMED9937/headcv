# Failed deploy or migration

**Type:** how-to (runbook) · **Owner:** founder · **Checked:** 2026-12-17 against `tooling/vercel-build.mjs`, `.github/workflows/neon-cleanup.yml` and drizzle-orm 1.0.0-rc.3

## A production build failed

**Effect on users:** none. The last good deployment stays live. Only the new change has not shipped.

**Check.** In Vercel → Deployments, open the failed deployment and read its **Build Logs**. Find the first error, not the last one. The build runs these steps in this order:

1. `pnpm install --frozen-lockfile`
2. the web build (`vite build`)
3. the server bundle (`esbuild`)
4. installing `bcrypt` and `sharp` for the function
5. database migrations: production always, previews only when `MIGRATE_PREVIEW_DATABASE=true`

**Fix.**

- **Install, web or server step:** reproduce it locally with `pnpm ci:local` (it includes the build), fix it in a pull request, and merge.
- **Lockfile error:** someone changed `package.json` without committing `pnpm-lock.yaml`. Run `pnpm install` and commit the lockfile.
- **Migration step:** see the next section.

## A migration failed in the build

**What happens:**

- Migrations are the last build step, so everything else has already built.
- Drizzle runs all pending migrations in **one transaction**. If one fails, none of them are applied.
- The deploy fails, and the old version stays live on the old schema.

Users are not affected, but nothing new can ship until this is fixed.

**Check.** Read the error from `drizzle-kit migrate` in the build log. Usual causes:

- Production data breaks a rule the migration adds. For example, `SET NOT NULL` on a column that has empty rows, or a unique index over duplicate values.
- A migration that does not only add things: a rename, a type change or a drop.
- A statement that cannot run inside a transaction, such as `CREATE INDEX CONCURRENTLY`.

**Fix.**

1. Revert the merge that added the migration, in a pull request (`git revert -m 1 <merge-commit>`), and merge it, so `main` can deploy again.
   - The failed migration never reached production, so removing it is safe there.
   - Developers who already applied it to a local database reset that database.
2. Write the migration again in a new pull request, following [how to change the database schema](../backend/how-to/change-the-database-schema.md). If production data must be cleaned up first, put that in its own earlier migration (a custom migration), or split the change into steps.
3. **Test it on the preview.** Every pull request's preview migrates its own Neon branch, a copy-on-write copy of the production database. If the preview build passes the migration step, production almost always will. "Almost", because the copy keeps the data from when the branch was made; for a fresh copy, delete the branch in Neon and redeploy the preview.

Never edit a migration that is already applied in production. Never run SQL by hand on the production database to "help" a migration through: the migration table would no longer match the schema.

## Preview deployments fail: "Resource provisioning failed"

**Cause:**

- Each preview gets a Neon branch called `preview/<git-branch>`.
- The Neon plan caps how many branches exist at once.
- The Neon integration deletes a branch only when its Vercel deployments are deleted, which can take months.
- So `neon-cleanup.yml` deletes the branch as soon as its pull request closes.

**Check:**

1. Count the branches in the Neon console → Branches.
2. In GitHub → Actions → "Cleanup Neon preview branch", look for failed runs. The workflow needs the repository variable `NEON_PROJECT_ID` and the secret `NEON_API_KEY`.

**Fix:**

1. In the Neon console, delete `preview/*` branches whose pull requests are closed. **Never delete the production (default) branch.**
2. Fix the workflow if it failed. For example, an expired `NEON_API_KEY` needs a new key from the founder.
3. Redeploy the failed preview in Vercel: open the deployment, then **Redeploy**.

## Verify

- **Production:** Deployments shows the new deployment as **Current**, and `/api/health` answers 200.
- **Previews:** the preview build passes the migration step and the preview site opens.

## Escalate

Tell the founder if:

- a failing migration blocks an urgent fix;
- production data needs cleaning before a migration can run;
- a Neon or GitHub setting needs changing.

## Based on

- Drizzle's migrator source (`drizzle-orm/pg-core/async/session.js`): all pending migrations run in one transaction
- [Drizzle: migrations](https://orm.drizzle.team/docs/migrations)
- [Neon: the Vercel-managed integration](https://neon.com/docs/guides/vercel-managed-integration): preview branches come from the default branch and are deleted with their deployments
- [Martin Fowler: parallel change](https://martinfowler.com/bliki/ParallelChange.html): expand first, contract later
