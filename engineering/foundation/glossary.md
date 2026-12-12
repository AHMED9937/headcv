# Glossary

**Type:** reference · **Owner:** founder · **Checked against code:** `main` at `a9d168b`, 2026-12-12

One meaning per word, used the same way in code, docs, issues and conversation. When the code uses a different word, it is shown in `code`. If you add a term to the product, add it here in the same PR.

## Resumes

| Term | Meaning | In code |
|---|---|---|
| **Resume** | One CV a user owns. A row in the `resume` table; all its content is one JSON document in the `data` column. | `resume`, `Resume` |
| **Resume data** | The JSON shape of a resume's content: picture, basics, summary, sections, custom sections, metadata. Defined once, in `packages/schema/src/resume/data.ts`. | `ResumeData`, `resumeDataSchema` |
| **Section** | A built-in part of a resume: experience, education, projects, skills, languages, interests, awards, certifications, publications, volunteer, references. | `sectionsSchema` |
| **Custom section** | A section the user names and adds. | `customSections` |
| **Item** | One entry in a section, for example one job in Experience. | `*ItemSchema` |
| **Template** | A PDF design. There are 15, each with a short code name (`azurill` … `scizor`). | `templateSchema` in `packages/schema/src/templates.ts` |
| **Builder** | The screen where a user edits a resume, at `/builder/<resumeId>`. | `apps/web/src/routes/builder/$resumeId` |
| **Guided editor** | The builder mode that walks a user through one step at a time. | `GuidedEditor` |
| **Patch** | A list of JSON Patch (RFC 6902) operations that changes resume data. The only way content is changed (architecture invariant 7). | `JsonPatchOperation`, `applyResumePatches` |
| **Public resume** | A resume anyone can open at `/<username>/<slug>`. Off by default. | `isPublic` |
| **Slug** | The resume's part of the public address. Unique per user. | `slug` |
| **Password** (on a resume) | Optional; a visitor must enter it to see a public resume. Stored hashed. | `password`, `resume.verifyPassword` |
| **Locked** | A locked resume refuses all changes until it is unlocked. | `isLocked`, `resume.setLocked` |

## AI features

| Term | Meaning | In code |
|---|---|---|
| **Import** | Reading an existing resume (PDF, Word, image or pasted text) with AI to create resume data. Free users get one; it is their only AI. | `ai.parsePdf`, `ai.parseDocx`, `ai.parseImage`, `ai.parseText`, `importProcedure` |
| **Field AI actions** | The Improve, Suggest, Grammar and Shorter buttons under a text field. | `ai.rewriteField` |
| **ATS Score** | HeadCV's score for how well a resume reads to applicant tracking systems. The rules are in code; AI judges changed lines. Pro only. | `packages/resume/src/ats`, `ai.analyzeResume` |
| **Job match** | The ATS Score checked against a job description the user pastes. | `jobDescription` |
| **Analysis** | The saved result of an ATS check, one per resume. | `resume_analysis` |
| **Agent** | The AI chat that can propose changes to a resume. | `packages/api/src/features/agent` |
| **Thread** | One agent conversation. | `agent_threads` |
| **Action** | A change the agent proposed or applied, which the user can undo. | `agent_actions` |
| **AI provider** | The AI service and model that answer, set by the `AI_*` environment variables (for example `AI_PROVIDER`, `AI_MODEL`, `AI_FALLBACK_MODEL`). | `aiProvidersService` |

## Plans and billing

| Term | Meaning | In code |
|---|---|---|
| **Plan** | What a user pays for: `free`, `trial_pass` (one-time 7-day pass), `monthly`, `yearly`. `trial` is a retired weekly product that old rows may still have. | `PlanSlug`, `user_subscription.plan` |
| **Pro** | Any plan that gives paid access right now. Decided only by `getEffectiveAccess`. | `"paid"` |
| **Free plan** | One resume (it cannot be deleted), one import, no other AI. | `PLAN_LIMITS.free` |
| **Subscription** | The one row per user that holds plan, status and billing period. Created on first use; changed only by payment webhooks. | `user_subscription` |
| **Status** | `active`, `pending` (checkout started), `on_hold`, `cancelled`, `expired`, `failed`. | `user_subscription.status` |
| **Usage** | Counters of imports and AI chats used. | `user_usage` |
| **Upgrade reason** | Why the upgrade dialog opened: `badge`, `ai-pro`, `resume-limit`, `import-limit`, `delete-pro`, `ats-score`. The server sends it with `UPGRADE_REQUIRED`. | `upgradeReasonSchema` |
| **Payment provider** | The company that takes payments. Dodo Payments today; `epay` is an unfinished stub. | `PaymentProvider`, `getPaymentProvider` |
| **Webhook** | A signed message from Dodo saying a payment or subscription changed. | `processDodoWebhook` |
| **Webhook ID** | Dodo's unique ID for one webhook delivery. Each is processed once. | `webhook_event_log.webhook_id` |

## Accounts and access

| Term | Meaning | In code |
|---|---|---|
| **User** | A person with an account. Has a unique username. | `user` |
| **Session** | A signed-in browser, held in a cookie. | `session` |
| **API key** | A key a user creates to call the REST API or MCP. Sent as the `x-api-key` header. | `apikey` |
| **OAuth client** | An app (usually an AI assistant) that a user allowed to act for them through MCP. | `oauth_client` |
| **MCP** | Model Context Protocol. Lets AI assistants list, read and patch a user's resumes at `/mcp`. | `packages/mcp`, `apps/server/src/mcp` |
| **Trusted domain** | An email domain allowed for email sign-up (`SIGNUP_ALLOWED_EMAIL_DOMAINS`; default Gmail, Outlook, iCloud). Social sign-in skips this check. | `isEmailDomainAllowed` |
| **Flags** | On/off switches set by environment variables, such as `FLAG_DISABLE_SIGNUPS`. The web app reads a safe subset through `flags.get`. | `FeatureFlags` |

## Code and delivery

| Term | Meaning | In code |
|---|---|---|
| **Workspace** | One app or package in the monorepo, with its own `package.json`. | `pnpm-workspace.yaml` |
| **App** | A workspace that is deployed: `web` or `server`. | `apps/*` |
| **Package** | A shared workspace used by the apps, named `@headcv/<name>`. | `packages/*` |
| **Tag** | A label in a workspace's `turbo.json` (for example `runtime:server`) that `turbo boundaries` uses to block wrong imports. | `turbo.json` |
| **Feature** (API) | One folder in `packages/api/src/features/` that owns a part of the API: its router, service and tests. | `features/*` |
| **Procedure** | One API call, defined with oRPC. | `publicProcedure`, `protectedProcedure`, `aiProcedure`, `importProcedure` |
| **Router** | A group of procedures. All of them are joined in `@headcv/api/routers`. | `router.ts` |
| **Locale** | A language and region: `en-US` or `ar-SA`. | `Locale` |
| **Catalog** | A translation file (`.po`) in `apps/web/locales/`. | Lingui |
| **Preview** | The Vercel deployment made for each pull request, with its own database branch. | `VERCEL_ENV=preview` |

## Based on

- [Martin Fowler: Ubiquitous Language](https://martinfowler.com/bliki/UbiquitousLanguage.html): one shared vocabulary, used in code and in conversation
- [Diátaxis: reference](https://diataxis.fr/reference/): describe, do not explain; structure that mirrors the product
- The schema, router and service files named in the "In code" column
