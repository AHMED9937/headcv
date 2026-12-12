# Data model

**Type:** reference · **Owner:** founder · **Checked against code:** `main` at `a9d168b`, 2026-12-12 · **Update:** in the same PR as any schema change

HeadCV has 23 tables in one Postgres database, defined with Drizzle in `packages/db/src/schema/`. The diagrams show keys and links only. **The schema files are the column reference**: each column's type, default and comment is there, and it cannot drift from the database. Relations for Drizzle queries are in `packages/db/src/relations.ts`.

| File | Tables | Owned by |
|---|---|---|
| `resume.ts` | `resume`, `resume_statistics`, `resume_analysis` | resume feature |
| `billing.ts` | `user_subscription`, `user_usage`, `webhook_event_log` | billing feature |
| `agent.ts` | `ai_providers`, `agent_threads`, `agent_messages`, `agent_attachments`, `agent_actions` | agent feature |
| `auth.ts` | `user`, `session`, `account`, `verification`, `two_factor`, `passkey`, `apikey`, `jwks`, `oauth_client`, `oauth_access_token`, `oauth_refresh_token`, `oauth_consent` | Better Auth |

## Rules for every table

- **IDs are text, made in code** by `generateId`. Postgres has no default, so a hand-written `INSERT` needs an `id`.
- **`updated_at` is set by Drizzle, not by the database** (`$onUpdate`). An `UPDATE` in raw SQL leaves it unchanged. This matters for resumes: the builder uses `updated_at` to detect edits that clash.
- **Times have time zones** (`timestamp with time zone`).
- **Deleting a user deletes everything they own.** Every link to `user` is `on delete cascade`.
- **The database does not check JSON.** `resume.data` and other `jsonb` columns are checked by Zod in code before they are written.

## Resumes

```mermaid
erDiagram
  user ||--o{ resume : owns
  resume ||--o| resume_statistics : "views and downloads"
  resume ||--o| resume_analysis : "saved ATS result"
  resume {
    text id PK
    text user_id FK
    text slug "unique with user_id"
    jsonb data "ResumeData"
    boolean is_public
    boolean is_locked
    text password "bcrypt hash, nullable"
    timestamptz updated_at
  }
  resume_statistics {
    text id PK
    text resume_id FK "unique"
  }
  resume_analysis {
    text id PK
    text resume_id FK "unique"
    jsonb analysis
  }
```

- A resume's whole content is the `data` column. Its shape is `resumeDataSchema` in `packages/schema/src/resume/data.ts`; change the shape there first.
- `slug` is unique per user, so two users can share one.
- Deleting a resume deletes its statistics and analysis. Agent rows that point to it keep their row with the link set to empty.

## Plans and billing

```mermaid
erDiagram
  user ||--o| user_subscription : "has one"
  user ||--o| user_usage : "has one"
  user_subscription {
    text id PK
    text user_id FK "unique"
    text provider "dodo or epay"
    text provider_customer_id
    text provider_subscription_id
    text plan "free, trial_pass, monthly, yearly"
    text status "active, pending, on_hold, cancelled, expired, failed"
    timestamptz current_period_end
    boolean cancel_at_period_end
    timestamptz trial_used_at
    jsonb metadata "pending checkout, raw provider data"
  }
  user_usage {
    text id PK
    text user_id FK "unique"
    int resume_uploads_used "imports"
    int ai_chats_used
  }
  webhook_event_log {
    text id PK
    text webhook_id "unique"
    text event_type
  }
```

- **One subscription row per user.** It is created the first time code asks for it (`billingService.getSubscription`), as `free` and `active`. Only checkout, the success-page check and payment webhooks change it after that.
- `status = 'pending'` means a checkout was started and not yet paid. The plan stays `free` until payment is confirmed.
- Whether the user is Pro is **not** a column. It is worked out from plan, status and period end by `getEffectiveAccess`.
- `webhook_event_log` exists only to process each Dodo delivery once: the unique `webhook_id` makes a repeat `INSERT` do nothing.
- `trial` (retired weekly product) and `trial_ends_at` stay for old rows.

## AI agent

```mermaid
erDiagram
  user ||--o{ agent_threads : starts
  agent_threads ||--o{ agent_messages : contains
  agent_threads ||--o{ agent_attachments : has
  agent_threads ||--o{ agent_actions : proposes
  resume |o--o{ agent_threads : "source and working resume"
  resume |o--o{ agent_actions : changes
  agent_actions {
    text id PK
    text thread_id FK
    text resume_id FK "set null on delete"
    jsonb operations "JSON Patch"
    jsonb snapshot_data "for undo"
    timestamptz reverted_at
  }
```

- An action stores the patch it applied and a snapshot of the resume before it, so the user can undo it.
- `ai_providers` (user-saved AI keys, encrypted with `ENCRYPTION_SECRET`) is **not used**: the code reads the provider from `AI_*` variables only. It stays from the original project.

## Accounts (Better Auth)

```mermaid
erDiagram
  user ||--o{ session : "signed-in browsers"
  user ||--o{ account : "password or social login"
  user ||--o{ two_factor : ""
  user ||--o{ passkey : ""
  user ||--o{ apikey : ""
  user ||--o{ oauth_client : registers
  oauth_client ||--o{ oauth_access_token : issues
  oauth_client ||--o{ oauth_refresh_token : issues
  oauth_client ||--o{ oauth_consent : "user allowed"
  user {
    text id PK
    text email
    boolean email_verified
    text username "unique"
    text role "user or admin"
    boolean banned
  }
```

- Better Auth reads and writes these tables itself. Their columns must match what Better Auth and its plugins expect; `packages/db/src/schema/auth.test.ts` guards them. When you add or upgrade a Better Auth plugin, check its schema needs first.
- `verification` holds short-lived tokens (email verification, password reset). `jwks` holds signing keys, **encrypted with `AUTH_SECRET`**: a database used with a different secret fails with "Failed to decrypt private key" (see [setup troubleshooting](../foundation/setup.md)).

## Changing the schema

1. Edit the table in `packages/db/src/schema/`.
2. Generate the migration: `npx @dotenvx/dotenvx run -f .env -- pnpm db:generate`. It writes a new folder in `migrations/` with `migration.sql` and `snapshot.json`.
3. Read the SQL. It must only add ([ADR 0007](../decisions/0007-migrations-run-automatically-and-only-add.md)): new tables, new nullable columns, or columns with defaults.
4. Restart `pnpm dev`; the server applies it. Check the change in `pnpm db:studio` or `psql`.
5. Commit the schema change, the migration folder and this page in one PR.

## Based on

- [Drizzle ORM: schema declaration](https://orm.drizzle.team/docs/sql-schema-declaration) and [migrations](https://orm.drizzle.team/docs/migrations)
- [Mermaid: entity relationship diagrams](https://mermaid.js.org/syntax/entityRelationshipDiagram.html)
- Data-dictionary practice: keys and links in the diagram, column detail in one place that cannot drift (here, the schema files)
- `packages/db/src/schema/*.ts` and `packages/db/src/relations.ts`
