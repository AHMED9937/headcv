# Backend overview

**Type:** explanation · **Owner:** founder · **Checked against code:** `main` at `a9d168b`, 2026-12-12 · **For:** anyone changing `apps/server`, `packages/api`, `packages/auth`, `packages/db`, `packages/env` or `packages/email`

Read [architecture](../foundation/architecture.md) first. This page goes one level down: how a request travels through the server, how an API feature is laid out, and what each part of the backend does. The next pages are the [data model](./data-model.md) and two [request walkthroughs](./life-of-a-request.md). To make a change, go to [build and run](#build-and-run).

## The shape in one paragraph

`apps/server` is thin. It maps URLs to handlers and holds the few routes that are not part of the API: auth, the payment webhook, MCP, uploads and SEO files. All API behaviour lives in `packages/api`, written with **oRPC**: each API call is a typed *procedure*, and the web app calls it like a local function with full types. The same procedures are also served as REST with an OpenAPI description and called in-process by the MCP server. Below the API, `packages/db` talks to Postgres through Drizzle, and `packages/auth` wraps Better Auth.

## How a request is handled

```mermaid
flowchart TD
  req[HTTP request] --> hono[Hono route table<br/>apps/server/src/http/app.ts]
  hono -- "/api/rpc/*" --> rpc[RPCHandler<br/>apps/server/src/rpc/handler.ts]
  hono -- "/api/openapi/*" --> oapi[OpenAPIHandler<br/>apps/server/src/openapi/handler.ts]
  hono -- "/mcp" --> mcp[MCP handler<br/>calls the router in-process]
  hono -- "/api/auth/*" --> auth[Better Auth handler]
  hono -- "/api/webhooks/dodo" --> hook[Webhook route<br/>raw body]
  rpc & oapi & mcp --> ctx["Initial context<br/>locale, request headers"]
  ctx --> mw["Procedure middleware<br/>1. who is calling (publicProcedure)<br/>2. must be signed in (protectedProcedure)<br/>3. must be Pro (aiProcedure) or have an import left (importProcedure)<br/>4. rate limit"]
  mw --> val[Input checked against the Zod DTO]
  val --> h[Procedure handler]
  h --> svc[Feature service<br/>business rules, always given userId]
  svc --> db[(Postgres via Drizzle)]
```

1. **Route.** `createApp` sends the request to one of a few handlers. Everything under `/api/rpc` and `/api/openapi` goes to oRPC.
2. **Initial context.** The handler gives oRPC the request's locale (the `locale` cookie, then `Accept-Language`; `getRequestLocale`) and headers.
3. **Middleware.** The procedure's builder runs its middleware in order. `publicProcedure` finds the caller: an `x-api-key` header first, else an OAuth bearer token, then the session cookie (`resolveUserFromRequestHeaders`). Each stricter builder adds one check on top. Rate-limit middleware is added per procedure with `.use(...)`.
4. **Validation.** `.input(...)` rejects a bad request before the handler runs. `.output(...)` declares the response shape. Only 31 of the 54 handlers have one today; without it, the service itself must choose the fields it returns, so a database row is never sent as it is.
5. **Handler and service.** The handler is short: it passes `context.user.id` and the input to the feature's service. The service holds the rules and the queries.
6. **Errors.** Code throws `ORPCError` with a code such as `NOT_FOUND`, `UNAUTHORIZED` or `UPGRADE_REQUIRED`. Procedure-specific errors are declared with `.errors({...})`, for example `RESUME_VERSION_CONFLICT`. The handlers log errors with `console.error`.

## The ways in

| Path | Who uses it | Handler | Notes |
|---|---|---|---|
| `/api/rpc/*` | the web app | `handleRpc` | oRPC protocol; the browser client batches calls (`BatchLinkPlugin`). |
| `/api/openapi/*` | scripts and integrations | `handleOpenApi` | The same router as REST, plus `resume.downloadPdf`. The spec is at `/api/openapi/spec.json`. |
| `/mcp` | AI assistants | `handleMcp` | Needs an OAuth token or API key. Tools call the oRPC router in-process (`createRouterClient`), so they get the same checks as the web app. `GET` answers 405. |
| `/api/auth/*` | the web app, OAuth clients | `handleAuth` | Better Auth's own handler, not oRPC. `/api/auth/oauth` is the login and consent page for MCP clients. |
| `/api/webhooks/dodo` | Dodo Payments | `handleDodoWebhook` | Reads the raw body for signature checks. See [walkthrough 2](./life-of-a-request.md#2-a-payment-makes-a-user-pro). |
| `/api/health` | uptime checks, Docker | `handleHealth` | Checks the database and storage, each with a 1.5 s timeout. |
| `/uploads/*`, `/api/uploads/*` | browsers | `handleUpload` | Serves stored files. |
| `/.well-known/*` | OAuth and MCP clients | `apps/server/src/openapi/metadata.ts` | Auth server and MCP discovery data. |
| `/robots.txt`, `/sitemap.xml`, `/llms.txt`, `/schema.json` | crawlers, tools | `apps/server/src/static/` | `schema.json` is the resume JSON schema. |

## Anatomy of an API feature

Each folder in `packages/api/src/features/` owns one part of the API. The `resume` feature shows the usual layout:

| File | Holds |
|---|---|
| `router.ts` | Joins the feature's procedures into one object. Big features split them into files: `crud.ts`, `sharing.ts`, `tags.ts`, `event-router.ts`. |
| `crud.ts` and the like | The procedures: builder, `.route({...})` (method, path and text for OpenAPI), `.input`, `.use(rateLimit)`, `.output`, `.errors`, `.handler`. |
| `service.ts` | The rules and Drizzle queries. Every function that touches user data takes a `userId`. |
| `*.test.ts` | Tests next to the code they test. |
| `index.ts` | What other packages may import from this feature (through `packages/api/package.json` exports). |

DTOs shared by several procedures live in `packages/api/src/dto`. All feature routers are joined in `packages/api/src/routers/index.ts`; the keys there (`resume`, `billing`, `ai` and so on) are the first part of every call name, as in `orpc.resume.patch`.

## Who may call what

| Builder | Allows | Use it for |
|---|---|---|
| `publicProcedure` | anyone; `context.user` may be `null` | public data only (nine procedures today, listed in [architecture](../foundation/architecture.md#invariants)) |
| `protectedProcedure` | signed-in users | almost everything |
| `aiProcedure` | signed-in users on a paid plan | AI calls. One exception: `ai.analyzeResume` (the ATS Score) uses `protectedProcedure` and checks the plan in its handler, after checking the user owns the resume |
| `importProcedure` | signed-in users with a free resume slot and an import left | reading an existing resume with AI; the import is given back if the AI fails |

Nothing is denied by default. Choosing the builder is the security decision; reviewers check it on every new procedure.

## The parts of the backend

| Part | Where | What to know |
|---|---|---|
| Accounts and sign-in | `packages/auth/src/config.ts`, `apps/server/src/http/auth.ts` | Better Auth with email and password (verified email required, trusted domains only), Google, Apple, GitHub, LinkedIn and custom OIDC, passkeys, two-factor, API keys, usernames, and an OAuth provider so MCP clients can sign in. Better Auth stores its data in its own tables (see [data model](./data-model.md)). |
| Plans and payments | `packages/api/src/features/billing` | Plans and limits are in `service.ts` (`PLAN_LIMITS`, `getEffectiveAccess`, `entitlementService`). Dodo sits behind `PaymentProvider` ([ADR 0006](../decisions/0006-payments-behind-a-provider-interface.md)). Checkout, the success-page check (`verifyAndActivate`) and webhooks all write the one `user_subscription` row. |
| Resumes | `packages/api/src/features/resume` | Create, import, patch, update, lock, share with a password, tags, statistics and analysis. Free users cannot delete. Every change sends a `pg_notify` so open builder tabs refresh. |
| AI and agent | `packages/api/src/features/ai`, `agent`, `ai-providers` | Every model call uses the one provider set by the `AI_*` variables. The agent needs `REDIS_URL` (resumable streams). The AI track, Sprints 9 to 11, covers this. |
| File storage | `packages/api/src/features/storage` | Local disk, or S3 when `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` and `S3_BUCKET` are all set (`getStorageService`). Images are resized with `sharp` unless `FLAG_DISABLE_IMAGE_PROCESSING` is on. |
| Email | `packages/email` | React Email templates sent over SMTP. If any of `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` and `SMTP_FROM` is missing, the whole email, links included, is written to the log instead. |
| Flags | `packages/api/src/features/flags`, `FLAG_*` variables | On/off switches. `flags.get` gives the web app a safe subset. |
| Rate limits | `packages/utils/src/rate-limit.ts`, `packages/api/src/middleware/rate-limit` | Counters in memory, per process or function instance, on only in production. Paid users get higher limits (`orpcPaid`). Better Auth limits sign-in separately. |
| Configuration | `packages/env/src/server.ts` | Every variable, checked by Zod when `@headcv/env/server` is first imported, which is at server start. A missing or malformed required variable stops the server. |
| Startup | `apps/server/src/startup/checks.ts` | Node only: runs migrations, then checks the local storage folder can be written. Vercel does neither at start ([ADR 0007](../decisions/0007-migrations-run-automatically-and-only-add.md)). |

## Testing the backend

- Tests use Vitest and sit next to the code (`service.test.ts`, `router.test.ts`).
- **There is no test database.** Tests replace `@headcv/db/client`, `@headcv/env/server` or a service with `vi.mock`, or test pure functions. This keeps tests fast, but a wrong SQL query can pass them; check queries by hand against your local database.
- Run one package: `pnpm --filter @headcv/api test`. Run one file: `pnpm --filter @headcv/api test -- src/features/billing/webhook.test.ts`.
- New procedures need security tests: no session gives 401, another user's resume gives 404, and limits give `UPGRADE_REQUIRED` or 429.

## Build and run

When you change the backend:

- [API conventions](./api-conventions.md): names, routes, inputs, outputs, errors and the order of checks. **Reference.**
- [Add an API procedure](./how-to/add-an-api-procedure.md), with its test.
- [Change the database schema](./how-to/change-the-database-schema.md).
- [Add an environment variable](./how-to/add-an-environment-variable.md).
- [Make a feature Pro-only](./how-to/make-a-feature-pro-only.md).

When production misbehaves: [runbooks](../runbooks/README.md).

## Known limits

Facts a backend developer should know before they surprise you:

- **Rate limits count per instance.** On Vercel, several function instances each keep their own counters, so the real limit is higher than the number in the config.
- **Each open builder tab holds a live stream.** `resume.updates.subscribe` keeps a request open (up to the 60 s function limit on Vercel, then the tab reconnects after 2.5 s) and holds one Postgres connection while it is open.
- **Webhooks are processed inside the request.** Dodo waits up to 15 s; slow processing means a retry.
- **ePay is a stub** and `getPaymentProvider` always returns Dodo.
- **The `ai_providers` table is not used.** It comes from the original project, where users could save their own AI keys.

## Based on

- [oRPC: context](https://orpc.unnoq.com/docs/context) and [middleware](https://orpc.unnoq.com/docs/middleware): initial context from the handler, middleware context added per builder
- [matklad: ARCHITECTURE.md](https://matklad.github.io/2021/02/06/ARCHITECTURE.md.html): explain the shape, name the files
- [OWASP API Security Top 10 (2023)](https://owasp.org/API-Security/editions/2023/en/0x11-t10/): object-level authorization, response shaping, rate limits
- The code named on this page
