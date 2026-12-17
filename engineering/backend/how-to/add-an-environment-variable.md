# How to add an environment variable

**Type:** how-to · **Owner:** founder · **Checked against:** the commit that added `AI_FALLBACK_MODEL` (`dfb813966`), 2026-12-17

Use this for a new setting or secret the server reads: an API key, a feature switch, a limit. A variable that is missing from one of the places below is the most common cause of "works on my machine, `undefined` on Vercel".

## The places, at a glance

| # | Place | Why | Miss it and… |
|---|---|---|---|
| 1 | `packages/env/src/server.ts` | The Zod schema: name, type, default | `env.MY_VAR` does not exist |
| 2 | `turbo.json` → `globalEnv` | Turborepo hides unlisted variables from tasks (strict env mode) | the value is `undefined` in `pnpm dev` and CI |
| 3 | `.env.example` | Shows the next developer that it exists | nobody knows to set it |
| 4 | Vercel → Project → Settings → Environment Variables | Production and preview values | production runs without it |
| 5 | `docs/self-hosting/docker.mdx` | Self-hosters' reference (only if they need it) | self-hosters cannot use the feature |

## 1. Add it to the schema

In `packages/env/src/server.ts`, inside `server: { ... }`, next to related variables:

```ts
// Another model of the same provider, asked once when AI_MODEL answers "busy".
AI_FALLBACK_MODEL: z.string().min(1).optional(),
```

- Make it `.optional()` or give it a `.default(...)` unless the app truly cannot start without it. A new required variable takes production down if it is missing on Vercel.
- On/off switches: `FLAG_<NAME>: z.stringbool().default(false)`.
- Empty strings count as unset (`emptyStringAsUndefined`).
- The server checks the schema at start; a wrong value stops it with a clear error.

## 2. List it in Turborepo

Add the name to `globalEnv` in `turbo.json`. The AI variables are also listed under the `dev` task's `env`; follow that pattern only for AI variables.

## 3. Document it in `.env.example`

Add a commented line with a safe example value and one sentence on what it does, in the matching section:

```bash
# Another model of the same provider, asked once when the main model is busy
# (HTTP 429/503), so a busy model does not stop the AI features.
# AI_FALLBACK_MODEL="gpt-4.1-mini"
```

Never put a real secret in `.env.example`; it is in git.

## 4. Use it

```ts
import { env } from "@headcv/env/server";

if (env.AI_FALLBACK_MODEL) { /* ... */ }
```

- Read it only through `env`, never `process.env`, so the type and check apply.
- Server code only. **The browser has no environment variables.** If the web app needs a value, and it is safe for anyone to see, return it from `flags.get` (`FeatureFlags` in `packages/api/src/features/flags/service.ts`), as `trialAvailable` does.
- Tests replace `@headcv/env/server` with `vi.mock`. Add your variable to the mock in the tests that need it.

## 5. Set it where it runs

- **Locally:** add it to your root `.env` and restart `pnpm dev`.
- **Vercel:** after the PR is approved and **before** you merge, add it for Production (and Preview, if previews need it). The server reads variables at runtime, so a redeploy picks up a changed value. The team's Vercel settings make new variables sensitive, and `AGENTS.md` (SEO notes) records that such a value did not reliably reach the build step. So read new variables at runtime in the server, not inside `tooling/vercel-build.mjs`.
- **Self-hosting:** if self-hosters need it, add it to the variable reference in `docs/self-hosting/docker.mdx`.

## 6. Say it in the PR

In the PR description, list the new variable, whether it is required, and who must set it where. The PR checklist has a line for this.

## Based on

- [The Twelve-Factor App: config](https://12factor.net/config): config in the environment, never in code
- [Turborepo: environment variables, strict mode](https://turborepo.com/docs/crafting-your-repository/using-environment-variables)
- [T3 Env](https://env.t3.gg/docs/core): schema-checked variables at start
- [Vercel: environment variables](https://vercel.com/docs/environment-variables) and [sensitive variables](https://vercel.com/docs/environment-variables/sensitive-environment-variables)
