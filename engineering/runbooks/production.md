# Production at a glance

**Type:** reference · **Owner:** founder · **Checked:** 2026-12-17 against the Vercel project and `.github/workflows`

What runs where in production, where its settings live, and where to look when something is wrong. For why it is built this way, see [architecture](../foundation/architecture.md) and [ADR 0004](../decisions/0004-one-server-app-two-deployment-shapes.md).

## What runs where

| Part | Where | Settings (Vercel, Production) | Notes |
| --- | --- | --- | --- |
| Web app | Vercel CDN | none at runtime | `tooling/vercel-build.mjs` builds it with Vite. |
| Server | One Vercel function (`server.func`), Node 24, Fluid compute | `APP_URL`, `AUTH_SECRET` | Gets `/api`, `/uploads`, `/.well-known`, `/mcp` and a few SEO files (`vercel.json`). A request stops after 60 seconds. |
| Database | Neon Postgres | `DATABASE_URL`, `DATABASE_URL_UNPOOLED` | Every preview gets its own copy, a Neon branch called `preview/<git-branch>`. |
| File storage | S3-compatible bucket | `S3_*` | Uploaded photos and files, resume screenshots and PDFs. |
| Redis | hosted Redis | `REDIS_URL` | Only the AI chat agent uses it, to resume a reply stream. |
| Email | SMTP | `SMTP_*` | Verification, password reset and email-change mails. |
| Payments | Dodo Payments | `DODO_PAYMENTS_*`, `DODO_PRODUCT_*` | Dodo calls the webhook `/api/webhooks/dodo`. |
| AI | one provider, set by `AI_*` | `AI_PROVIDER`, `AI_MODEL`, `AI_API_KEY`, `AI_BASE_URL` | `AI_FALLBACK_MODEL` was **not set** on 2026-12-17; see [AI not working](./ai-not-working.md). |
| Sign-in with Google | Google Cloud OAuth client | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Better Auth handles the callback under `/api/auth`. |

All variables are described in [`.env.example`](../../.env.example), and the server checks them in `packages/env/src/server.ts`. To add one, see [add an environment variable](../backend/how-to/add-an-environment-variable.md).

Two rules about Vercel variables:

- A change takes effect **only in new deployments**. After changing a variable, redeploy production: open Deployments, choose the current production deployment, then **Redeploy**.
- Do not edit the preview `DATABASE_URL`, `POSTGRES_*` and `PG*` variables by hand. The Neon integration manages them.

## GitHub settings

| Name | Kind | Used by |
| --- | --- | --- |
| `NEON_PROJECT_ID` | repository variable | `neon-cleanup.yml`: deletes a PR's preview database when the PR closes |
| `NEON_API_KEY` | repository secret | the same workflow |

The Docker Hub (`DOCKER_*`), redeploy (`SSH_*`) and Crowdin (`CROWDIN_*`) secrets are **not set**. Those workflow steps see that and skip themselves, so their runs still show green.

## Where to look

**Health.** `https://www.headcv.com/api/health` checks the database and file storage only. It answers 200 with `"status":"healthy"`, or 503 with the part that failed. It does **not** check AI, Redis, email or payments.

**Logs.** Open Vercel → the project → Logs, or use the CLI from a linked checkout:

```bash
vercel logs --environment production --level error --since 1h
vercel logs --environment production --status-code 500 --since 24h
vercel logs --environment production --query "billing-webhook" --since 24h --expand
```

The server labels its log lines so you can search for them:

| Search for | Comes from |
| --- | --- |
| `[oRPC Server]` | an unexpected error in an API procedure |
| `[billing-webhook]` | the payment webhook. `DISPUTE OPENED`, `PAID TWICE` and `PAID BY SUBSCRIBER` all need a person. |
| `[billing]` | checkout and the payment check after checkout |
| `AI model busy` | the AI fell back to `AI_FALLBACK_MODEL` |
| `[agent]` | the AI chat agent |
| `[MCP]`, `[MCP oRPC]` | AI assistants connected through MCP |
| `[OpenAPI]` | the REST API |
| `[PDF API]` | PDF rendering |
| `There was an error sending mail`, `Failed to send …` | SMTP |
| `Database migrations failed` | Docker and local only. On Vercel, a failed migration shows in the build log instead. |

**Deploys.** Vercel → Deployments shows every build, which one is live (**Current**), and the build logs.

**Database.** In the Neon console, Branches lists production and the `preview/*` copies. Monitoring shows connections and load.

## Who can change what

Only the founder has admin access to Vercel, Neon, Dodo, the AI provider, Google Cloud and the GitHub repository settings. If a runbook step needs one of these and you do not have access, escalate to the founder with what you saw and what you already tried.

## Based on

- [Vercel: environment variables](https://vercel.com/docs/environment-variables): changes only apply to new deployments
- [Neon: the Vercel-managed integration](https://neon.com/docs/guides/vercel-managed-integration): one `preview/<git-branch>` branch per preview
- [Google SRE book: being on-call](https://sre.google/sre-book/being-on-call/): know your tools and your escalation path before you need them
