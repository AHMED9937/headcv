# How to change the database schema

**Type:** how-to · **Owner:** founder · **Tested:** 2026-12-17, by adding a practice column and generating its migration (then removing both)

Use this to add a table, a column or an index. Read the [data model](../data-model.md) and [ADR 0007](../../decisions/0007-migrations-run-automatically-and-only-add.md) first: migrations run on their own when you merge, and they must only add.

## 1. Edit the schema

Change the table in `packages/db/src/schema/<area>.ts`. Follow the [rules for every table](../data-model.md#rules-for-every-table):

- a new column is **nullable** or has a **default**, so existing rows and the old code still work
- IDs are `text` with `$defaultFn(() => generateId())`
- times are `timestamp(..., { withTimezone: true })`
- a link to `user` has `{ onDelete: "cascade" }`
- a column you filter by gets an index

If you add a table, export it from `packages/db/src/schema/index.ts` and add its relations to `packages/db/src/relations.ts`.

## 2. Generate the migration

```bash
pnpm --filter @headcv/db exec drizzle-kit generate --name add_resume_note
```

This needs no database and no `.env`. It writes `migrations/<timestamp>_add_resume_note/` with `migration.sql` and `snapshot.json`. Use a short name that says what changes. (`pnpm db:generate` also works, with a random name.)

**If drizzle-kit asks whether a column was renamed**, stop. A rename breaks the code that is still running during the deploy. Add the new column instead, and remove the old one in a later release.

## 3. Read the SQL

Open `migration.sql`. For a nullable column it is one line:

```sql
ALTER TABLE "resume" ADD COLUMN "note" text;
```

Stop and rethink if you see any of these: `DROP`, `RENAME`, `ALTER COLUMN ... TYPE`, `SET NOT NULL` on an existing column, or a new `NOT NULL` column without a default. Each breaks the running code or fails on existing rows.

## 4. Apply it locally

Restart `pnpm dev`. The server runs new migrations when it starts, and logs "Database migrations completed". Check the result:

```bash
docker compose -f compose.dev.yml exec postgres psql -U postgres -c '\d resume'
```

Or browse the tables with `npx @dotenvx/dotenvx run -f .env -- pnpm db:studio`.

## 5. If you need to change existing data

Do it in its own migration, after the column exists:

```bash
pnpm --filter @headcv/db exec drizzle-kit generate --custom --name backfill_resume_note
```

This creates an empty `migration.sql` for your own SQL. Keep it safe to run on a large table, and make it do nothing if it is run twice.

## 6. Commit and open the PR

Commit in one PR: the schema change, the whole migration folder, the code that uses the column, and an update to the [data model](../data-model.md) page if a table or link changed. `pnpm ci:local` checks that everything compiles. On merge, Vercel applies the migration during the production build.

**Never edit a migration that is already on `main`.** Fix it with a new one.

## Based on

- [Drizzle: migrations with drizzle-kit](https://orm.drizzle.team/docs/migrations) and [`drizzle-kit generate`](https://orm.drizzle.team/docs/drizzle-kit-generate), including custom migrations
- Expand and contract (parallel change): [Martin Fowler](https://martinfowler.com/bliki/ParallelChange.html)
- [Diátaxis: how-to guides](https://diataxis.fr/how-to-guides/)
