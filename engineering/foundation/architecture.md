# Architecture

**Type:** explanation · **Owner:** founder · **Checked against code:** `main` at `a9d168b`, 2026-12-12 · **Review:** twice a year, and in the same PR as any new workspace, external service or deployment target.

This page is the map. It tells you what the parts are, where they live and which rules hold everywhere. It names files and symbols instead of linking to lines, so it stays true while the code moves. Use your editor's symbol search to jump to a name.

## Bird's-eye view

HeadCV is a resume builder. A user writes a resume in the browser. Each resume is stored as **one JSON document** (`ResumeData`) in Postgres. The browser draws the PDF itself, so the server never renders pages for the builder.

There is **one server app** (`apps/server`, built on Hono). It serves:

- the typed API that the web app calls (oRPC, at `/api/rpc`)
- the same API as REST for outside tools (`/api/openapi`, described by `/api/openapi/spec.json`)
- sign-in and accounts (Better Auth, at `/api/auth/*`)
- an MCP server so AI assistants can read and edit a user's resumes (`/mcp`)
- the payment webhook (`/api/webhooks/dodo`)
- uploaded files, `robots.txt`, `sitemap.xml`, `llms.txt` and `schema.json`

The paid plan ("Pro") unlocks AI features and unlimited resumes. A user's plan is one row in `user_subscription`, and only Dodo Payments webhooks change it.

## System context

Who and what HeadCV talks to. This level is for everyone, technical or not.

```mermaid
flowchart LR
  user([Job seeker<br/>browser, English or Arabic])
  assistant([AI assistant<br/>MCP client])
  apiclient([Script or integration<br/>REST + API key])

  headcv[[HeadCV]]

  dodo[(Dodo Payments)]
  llm[(AI model provider<br/>set by AI_PROVIDER)]
  idp[(Sign-in providers<br/>Google, Apple, GitHub,<br/>LinkedIn, custom OIDC)]
  smtp[(Email server<br/>SMTP)]

  user -- "builds resumes, pays" --> headcv
  assistant -- "OAuth or API key" --> headcv
  apiclient -- "API key" --> headcv
  headcv -- "checkout, portal" --> dodo
  dodo -- "signed webhooks" --> headcv
  headcv -- "prompts" --> llm
  headcv -- "OAuth" --> idp
  headcv -- "verification and reset emails" --> smtp
```

## Containers: the three ways HeadCV runs

The same code runs in three shapes. The route table in `createApp` (`apps/server/src/http/app.ts`) is the same in all three; only what sits in front of it changes. [ADR 0004](../decisions/0004-one-server-app-two-deployment-shapes.md) records why.

### Production on Vercel

```mermaid
flowchart LR
  browser([Browser]) --> cdn
  subgraph vercel [Vercel]
    cdn[CDN<br/>web build: index.html, JS, CSS]
    fn[Function /server<br/>apps/server bundled by esbuild<br/>Node 24, max 60 s]
  end
  cdn -- "/api, /uploads, /.well-known, /mcp,<br/>schema.json, robots.txt, sitemap.xml, llms.txt" --> fn
  fn --> pg[(Postgres on Neon)]
  fn --> s3[(S3-compatible bucket)]
  fn -.-> redis[(Redis, if REDIS_URL is set<br/>AI agent streams)]
  fn --> ext[(Dodo, AI provider, SMTP)]
```

- `tooling/vercel-build.mjs` builds everything: the web app for the CDN, the server as one function, and the routing table. `vercel.json` points Vercel at it.
- Every path that is not a file and not a server path gets `index.html`, so page requests never reach the function.
- **Migrations run in the build**, for production only (previews only when `MIGRATE_PREVIEW_DATABASE=true`). If a migration fails, the deploy fails and the old version stays live.
- Each pull request gets a preview deployment with its own Neon database branch. `.github/workflows/neon-cleanup.yml` deletes the branch when the PR closes.
- A function has no lasting disk, so production needs the `S3_*` variables.

### Self-hosted with Docker

```mermaid
flowchart LR
  browser([Browser]) --> node
  subgraph container [Docker image, port 3000]
    node[apps/server<br/>API + web build + uploads]
  end
  node --> pg[(Postgres)]
  node --> store[(Local disk or S3)]
  node -.-> redis[(Redis, optional)]
```

- One Node process serves everything, including the web build from `apps/web/dist` (`serveWebDistStatic`).
- **Migrations run when the server starts** (`runStartupChecks` in `apps/server/src/startup/checks.ts`), before it accepts traffic.
- `compose.yml` starts Postgres, SeaweedFS (S3-compatible storage) and the app. `.github/workflows/docker-build.yml` publishes the image from `main` and from tags.

### Local development

`pnpm dev` starts Vite on port 3000 and the server on port 3001. Vite forwards `/api`, `/uploads`, `/.well-known` and `/schema.json` to the server (`apps/web/vite.config.ts`). The server runs migrations at start, as in Docker. See [setup](./setup.md).

| | Vercel | Docker | Local dev |
|---|---|---|---|
| Web build served by | CDN | the server | Vite dev server |
| Server entry | `apps/server/src/vercel.ts` | `apps/server/src/index.ts` | `apps/server/src/index.ts` |
| Migrations run | in the build | at server start | at server start |
| File storage | S3 (required) | local disk or S3 | local disk (`data/`) or SeaweedFS |
| Rate limits | on, per function instance | on, per process | off |

## Code map

Where things live. Every workspace has a `turbo.json` with tags; `turbo boundaries` uses them to block wrong imports (see invariant 6).

### Apps

| Path | Package | What it owns |
|---|---|---|
| `apps/web` | `web` | The single-page app: Vite, React 19, TanStack Router (file routes in `src/routes`), TanStack Query and Form, zustand stores, Lingui. Pages, dialogs (`src/dialogs`), the builder (`src/routes/builder/$resumeId`, `src/features/resume/builder`), and the oRPC browser client (`src/libs/orpc/client.ts`). |
| `apps/server` | `server` | The Hono app and its route table (`src/http/app.ts`), the oRPC and OpenAPI handlers (`src/rpc`, `src/openapi`), the auth adapter, the Dodo webhook route, the MCP handler (`src/mcp`), uploads and SEO files (`src/static`), and startup checks. |

### Packages

| Path | What it owns | Tags |
|---|---|---|
| `packages/api` | All API behaviour: one folder per feature in `src/features/*` (agent, ai, ai-providers, auth, billing, flags, resume, statistics, storage), the procedure builders in `src/context.ts`, rate limits in `src/middleware/rate-limit`, DTOs in `src/dto`. `@headcv/api/routers` joins the feature routers. | server, api |
| `packages/auth` | The Better Auth setup (`src/config.ts`): email and password, social sign-in, passkeys, two-factor, API keys, and the OAuth provider that MCP clients use. | server, infra |
| `packages/db` | The Drizzle client (`src/client.ts`) and schema (`src/schema/*`). Migrations are generated into the root `migrations/` folder. | server, infra |
| `packages/env` | Every server environment variable, validated with Zod (`src/server.ts`). Loads the root `.env`. | server, infra |
| `packages/email` | Email templates (React Email) and the SMTP transport. Without SMTP settings, emails are printed to the server log. | server, infra |
| `packages/mcp` | MCP tools, resources and prompts. They call the same oRPC router as the web app. | server, adapter |
| `packages/ai` | AI prompts (`src/prompts/*.md`), resume patch tools for the agent, and output clean-up (`src/resume/sanitize.ts`). | universal, domain |
| `packages/schema` | Zod schemas for resume data (`src/resume/*`), pages and templates. The single source of the resume shape. | universal, domain |
| `packages/resume` | Pure resume logic: JSON Patch (`src/patch.ts`), data clean-up, the ATS score (`src/ats`), readability. No database, HTTP or DOM. | universal, domain |
| `packages/content` | Curated writing help: job titles, phrases, skills, summary formulas. | universal, domain |
| `packages/pdf` | PDF templates and rendering with React PDF, behind `@headcv/pdf/browser` and `@headcv/pdf/server`. | rendering |
| `packages/fonts` | Font lists and loading for the PDF and the builder. | universal, domain |
| `packages/ui` | Shared UI components and hooks (Base UI, shadcn style), and the theme in `src/styles/globals.css`. | browser, ui |
| `packages/utils` | Small shared helpers, each behind its own export path (for example `@headcv/utils/rate-limit`). | universal, domain |
| `packages/import` | Importers for HeadCV JSON and JSON Resume files, with tests. **No app imports it today:** file import goes through AI parsing in `packages/api/src/features/ai`. | universal, domain |
| `packages/config` | Shared TypeScript and Vitest config. | tooling |

### Everything else

| Path | What it is |
|---|---|
| `migrations/` | Drizzle SQL migrations, one folder each. Generated, never hand-edited. |
| `tooling/` | Scripts that are not shipped: `ci-local.mjs`, `vercel-build.mjs`, image and preview builders, and the boundary lint rule `grit/workspace-boundaries.grit`. |
| `apps/web/locales/` | Translation catalogs. `apps/web/lingui.config.ts` ships only `en-US` and `ar-SA`; the other `.po` files come from the original project. |
| `docs/` | The public help site (docs.headcv.com, Mintlify). Not for developers. |
| `engineering/` | These docs. |
| `Doc/pack/` | Planning history. Read-only; see its README. |
| `skills/resume-builder/` | An agent skill for outside AI assistants that write HeadCV resume JSON. |
| `patches/` | pnpm patches for third-party packages. |

### Where is the thing that…

| …does this? | Look in |
|---|---|
| Defines an API call | `packages/api/src/features/<feature>/router.ts` |
| Decides who the caller is | `resolveUserFromRequestHeaders` in `packages/api/src/context.ts` |
| Blocks free users from AI | `aiProcedure` in `packages/api/src/features/billing/ai-procedure.ts` |
| Decides if a plan is paid | `getEffectiveAccess` in `packages/api/src/features/billing/service.ts` |
| Sets rate limits | `packages/utils/src/rate-limit.ts` (numbers), `packages/api/src/middleware/rate-limit/index.ts` (use) |
| Maps a URL to a handler | `createApp` in `apps/server/src/http/app.ts` |
| Lists environment variables | `packages/env/src/server.ts` |
| Defines a table | `packages/db/src/schema/*.ts` |
| Defines the resume shape | `packages/schema/src/resume/` |
| Saves builder edits | `apps/web/src/features/resume/builder/draft.ts` |
| Draws a PDF template | `packages/pdf/src/templates/<name>/` |
| Holds an AI prompt | `packages/ai/src/prompts/` |
| Registers an MCP tool | `packages/mcp/src/tools.ts` |
| Sets the brand colours | `packages/ui/src/styles/globals.css` |
| Builds production | `tooling/vercel-build.mjs` |

## Invariants

Rules that hold everywhere. Several are about something that must **not** exist, so you cannot find them by reading one file. If a change breaks one, stop and ask.

1. **Every API procedure picks its gate on purpose.** It starts from one of `publicProcedure`, `protectedProcedure`, `aiProcedure` or `importProcedure`. Nothing denies by default, so a reviewer must check the choice. The public list is short; keep it that way: `auth.providers.list`, `billing.getPlans`, `billing.getLocalizedPricing`, `flags.get`, `resume.getBySlug`, `resume.verifyPassword`, and the three `statistics` counters.
2. **The user comes from the server, never from input.** `context.user` is resolved from the session cookie, the `x-api-key` header or an OAuth bearer token. Queries on user data filter by `userId` from that context. Another user's resume answers `NOT_FOUND`, so nobody can learn that it exists.
3. **Only the server decides the plan.** The web app may hide a button, but `aiProcedure` and the billing service check again on every call.
4. **Every AI call is paid-only, with one exception.** `importProcedure` lets a free user import one existing resume, because that is how they start.
5. **The database IDs are made in code** (`generateId`), not by Postgres. A hand-written `INSERT` needs an `id`.
6. **Imports follow the boundaries.** Packages never import apps; browser code never imports server packages; no workspace imports another's `src` folder. `turbo boundaries` and the Grit rule enforce this in CI ([ADR 0001](../decisions/0001-workspace-boundaries.md)).
7. **Resume content changes through JSON Patch.** The builder, the AI agent and MCP all send patch operations, applied by `applyResumePatches` from `@headcv/resume/patch` and checked against the schema. A locked resume refuses every change.
8. **Migrations only add.** Vercel applies them before the new code takes traffic, while the old code still runs. Add a column now; remove the old one in a later release ("expand, then contract").
9. **Nothing important lives in server memory.** Live builder updates use Postgres `LISTEN/NOTIFY`, so they work across instances. The one exception is rate-limit counters, which are kept per instance.
10. **Webhooks are verified before they are read.** The raw body is checked against the signature first, and each `webhook-id` is processed only once (`webhook_event_log`).
11. **There is no server-side rendering.** The web app is static files. Do not add code that expects a server render.

## Cross-cutting concerns

| Concern | How it works | Read more |
|---|---|---|
| Authentication | Better Auth. Cookie sessions for the web app, API keys for scripts, OAuth tokens for MCP clients. Email sign-up needs a verified address from an allowed domain (`SIGNUP_ALLOWED_EMAIL_DOMAINS`). | [Backend overview](../backend/README.md#the-parts-of-the-backend) |
| Errors | Procedures throw `ORPCError` with a code. `UPGRADE_REQUIRED` carries a reason, and the web client opens the upgrade dialog for it (`openUpgradeOnLimit`). | [Backend overview](../backend/README.md#how-a-request-is-handled) |
| Configuration | Environment variables only, checked by Zod when the server starts. A new variable goes in `packages/env/src/server.ts`, `turbo.json` `globalEnv`, `.env.example`, and Vercel. | [workflow](./workflow.md) |
| Languages | Lingui, English and Arabic, with right-to-left layout for Arabic. CI fails if a catalog is missing a translation. | [first change](./first-change.md) |
| Rate limits | In memory, in production only. Paid users get higher limits. Better Auth has its own limits for sign-in. | [Backend overview](../backend/README.md#known-limits); security track (Sprints 12–14) |
| Live updates | Saving a resume calls `pg_notify`; open builder tabs listen through `resume.updates.subscribe` and refetch. | [life of a request](../backend/life-of-a-request.md) |
| Logging | `console` output, read in the Vercel logs or the container logs. Webhook errors log the reason, never the secret or payload. | backend run docs (Sprint 5) |
| Tests | Vitest next to the code (`*.test.ts`). `pnpm ci:local` runs what GitHub runs. | [workflow](./workflow.md) |

## Based on

- [matklad: ARCHITECTURE.md](https://matklad.github.io/2021/02/06/ARCHITECTURE.md.html): bird's-eye view, code map, invariants (including what must not exist), name files instead of linking
- [The C4 model](https://c4model.com/): system context and container diagrams
- [Diátaxis: explanation](https://diataxis.fr/explanation/): one kind of page, one job
- [The Twelve-Factor App](https://12factor.net/): config in the environment, stateless processes, dev/prod parity
- [ADR 0001](../decisions/0001-workspace-boundaries.md) and the code named on this page
