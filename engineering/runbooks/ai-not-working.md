# AI not working

**Type:** how-to (runbook) · **Owner:** founder · **Checked:** 2026-12-17 against `packages/api/src/features/{ai,agent,ai-providers}`

All AI features use one provider and model, set by the `AI_*` variables in Vercel. Users cannot bring their own keys.

## Symptoms

| Users see | Status | Meaning |
| --- | --- | --- |
| "The AI is very busy right now. Please try again in a minute." | 503 | The provider answered 429, 503 or 529, and no fallback model answered. |
| "Could not reach the AI provider." or "The AI provider returned an error or is unreachable." | 502 | Any other provider error: a wrong key, no credit, a wrong `AI_BASE_URL`, or a provider outage. |
| "No tested AI provider is available." | 400 | `AI_PROVIDER`, `AI_MODEL` or `AI_API_KEY` is missing in this deployment. |
| "AI agent workspace is unavailable because REDIS_URL is not configured." | 412 | Only the chat agent is affected. `REDIS_URL` is missing. |
| An upgrade dialog | 403 | Not a fault: free users have no AI. |

## Check

1. Search the logs:

   ```bash
   vercel logs --environment production --since 1h --query "AI model busy"
   vercel logs --environment production --since 1h --status-code 502
   vercel logs --environment production --since 1h --status-code 503
   ```

   - `AI model busy, using the fallback model` means the fallback is working.
   - Many 503s with no such line means there is no fallback.
2. Look at the provider's status page for an outage.
3. In Vercel → Settings → Environment Variables (Production), check that the `AI_*` variables and `REDIS_URL` exist.

## Fix

- **Busy (503).** Set `AI_FALLBACK_MODEL` in Vercel Production to another model from the **same provider**, then redeploy. The fallback is tried once, only when the main model answers "busy".
  - On 2026-12-17 it was **not set** in production, so every busy answer reached users.
- **Unreachable (502).** Check the provider account: the key, the credit and the spending limits.
  - If the key was rotated, update `AI_API_KEY` and redeploy.
  - If the provider is down, wait. A fallback model only helps with "busy" answers.
- **Not configured (400 or 412).** Add the missing variable and redeploy. Variables only reach new deployments.
- **Wrong or poor answers** without errors are not an incident. Measure them with the ATS evaluation (`packages/api/src/features/ai/ats.eval.ts`, run with `pnpm --filter @headcv/api eval:ats`; it makes real, paid model calls) and fix them in a normal pull request.

## Verify

- As a Pro test account, use **Improve** on a field and run the ATS Score. Both should answer within a few seconds.
- `vercel logs --environment production --since 15m --status-code 503` shows no new AI errors.

## Escalate

Tell the founder if:

- the provider account has no credit, or the key must be replaced;
- the outage lasts long enough to consider switching `AI_PROVIDER`. Switching changes cost and answer quality, so run the ATS evaluation first if you can.

## Based on

- `packages/api/src/features/ai/router.ts` and `service.ts`: error codes, messages and the single fallback attempt
- [Google SRE book: handling overload](https://sre.google/sre-book/handling-overload/): limit retries so a busy service is not made busier
