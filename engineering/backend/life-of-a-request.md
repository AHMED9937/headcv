# Life of a request

**Type:** explanation · **Owner:** founder · **Checked against code:** `main` at `a9d168b`, 2026-12-12

Two real journeys, step by step, from the click to the database and back. Follow along in your editor: every step names the file and symbol that does the work. Read the [backend overview](./README.md) first.

1. [Saving an edit in the builder](#1-saving-an-edit-in-the-builder): the most common request
2. [A payment makes a user Pro](#2-a-payment-makes-a-user-pro): the request that matters most for money

## 1. Saving an edit in the builder

A user changes their job title in the builder.

```mermaid
sequenceDiagram
  participant B as Builder tab
  participant S as Server (/api/rpc)
  participant DB as Postgres
  participant T as Another open tab
  B->>B: store updates, wait 500 ms for more typing
  B->>S: resume.patch {id, operations}
  S->>S: who is calling? signed in? rate limit
  S->>DB: read resume WHERE id AND user_id
  S->>S: apply patch, check against schema
  S->>DB: UPDATE ... WHERE id AND user_id AND NOT locked
  S->>DB: pg_notify('resume_updated', event)
  S-->>B: the saved resume
  DB-->>S: notification (to the other tab's stream)
  S-->>T: event: resume.updated
  T->>S: resume.getById, then show the new data
```

**In the browser** (`apps/web/src/features/resume/builder/draft.ts`)

1. The form writes the change to the resume store (`useResumeStore`). The screen updates at once.
2. `syncResume` waits until typing pauses for 500 ms (`SAVE_DEBOUNCE_MS`), so a sentence is one save, not one per key.
3. `save` compares the last saved data with the current data and builds JSON Patch operations (`createResumePatches` from `@headcv/resume/patch`). No difference means no request.
4. It calls `orpc.resume.patch`. The oRPC client (`apps/web/src/libs/orpc/client.ts`) posts to `/api/rpc` with the session cookie.

**On the way in**

5. On Vercel the path starts with `/api`, so it goes to the server function. Locally, Vite forwards it to port 3001.
6. `createApp` sends `/api/rpc/*` to `handleRpc`, which gives oRPC the locale and headers.

**In the API** (`packages/api/src/features/resume/crud.ts`, procedure `patch`)

7. `publicProcedure` finds the user from the cookie; `protectedProcedure` answers 401 if there is none.
8. `.input(resumeDto.patch.input)` checks the shape of the operations.
9. `resumeMutationRateLimit` counts the call (higher limit for paid users; production only).
10. The handler calls `resumeService.patch` with `context.user.id`. The user ID never comes from the request body.

**In the service** (`packages/api/src/features/resume/service.ts`, `applyResumePatchTx`)

11. It reads the resume `WHERE id = … AND user_id = …`. Someone else's resume is simply not found: `NOT_FOUND`, the same answer as a resume that does not exist.
12. A locked resume stops here with `RESUME_LOCKED`.
13. It applies the operations and cleans the result (`applyResumePatches`, `normalizeResumeData`). Operations that fail or produce invalid resume data give `INVALID_PATCH_OPERATIONS` (400).
14. It writes the new `data`, again only `WHERE id AND user_id AND is_locked = false`, and returns chosen fields (never the password hash).
15. `notifyResumeUpdated` sends `pg_notify('resume_updated', …)`. If that fails, the save still counts.

**Back in the browser**

16. The saved resume replaces the cached copy and becomes the new baseline. If the user typed more while the request was in flight, another save is scheduled.
17. If the save fails, a toast says "Your latest changes could not be saved." and stays until a save works. Closing the tab flushes the waiting save first (`beforeunload`).

**In every other tab with this resume open**

18. Each builder tab keeps a stream open: `resume.updates.subscribe` (`packages/api/src/features/resume/event-router.ts`). On the server, `subscribeResumeUpdated` runs `LISTEN resume_updated` and passes on only events for this resume and this user.
19. The tab gets the event and refetches the resume (`refreshResumeFromServer`). Because this goes through Postgres, it works across server instances.

**Things to know**

- **Simultaneous saves: the last one wins.** The builder sends no `expectedUpdatedAt`, and `resumeService.patch` does not run in a transaction, so two saves at the same moment (two tabs, or the builder and the agent) can overwrite each other. The agent patches inside a transaction (`patchInTransaction`), and its undo sends `expectedUpdatedAt`, which gives `RESUME_VERSION_CONFLICT` (409) on a clash.
- **Each open stream costs something.** It holds a Postgres connection, and on Vercel a function, for up to 60 s; then the tab reconnects after 2.5 s.

**Tests:** `apps/web/src/features/resume/builder/draft.test.ts`, `packages/api/src/features/resume/access.test.ts`, `events.test.ts`, `normalize.test.ts`.

## 2. A payment makes a user Pro

A free user buys the monthly plan.

```mermaid
sequenceDiagram
  participant B as Browser
  participant S as Server
  participant D as Dodo Payments
  participant DB as Postgres
  B->>S: billing.createCheckoutSession {plan}
  S->>D: create checkout (metadata: userId)
  S->>DB: subscription: status pending, plan free
  S-->>B: checkoutUrl
  B->>D: pays on Dodo's page
  par Webhook
    D->>S: POST /api/webhooks/dodo (signed)
    S->>S: verify signature on raw body
    S->>DB: claim webhook_id (once only)
    S->>DB: subscription: active, monthly, period end
  and Success page
    D-->>B: redirect to /checkout/success
    B->>S: billing.verifyAndActivate
    S->>D: is this checkout paid?
    S->>DB: subscription: active, monthly
  end
  B->>S: any AI call
  S->>DB: getEffectiveAccess → paid
```

**Starting checkout** (`packages/api/src/features/billing/router.ts`, `createCheckoutSession`)

1. A signed-in user picks a plan. `getPaymentProvider()` returns the Dodo provider.
2. `createCheckoutSession` on the provider asks Dodo for a checkout page. It passes `metadata: { userId }` and the return address `/checkout/success`.
3. The subscription row is set to `status: 'pending'` with the plan still `free`, and the checkout ID is saved in `metadata`. (A user who already has a trial pass keeps it; the pending checkout is stored next to it.)
4. The browser goes to Dodo's page. HeadCV never sees card details.

**Two ways to activate.** After payment, two things race, and either one can activate the plan. Both write the same row, so it does not matter which comes first.

**A. The success page** (`apps/web/src/routes/checkout/success.tsx`)

5. Dodo sends the browser back to `/checkout/success`, which calls `billing.verifyAndActivate`.
6. The server asks Dodo whether the saved checkout is paid (`getCheckoutSession`). If it is, it sets the row to active with the paid plan. The user sees Pro at once, even if the webhook is late.

**B. The webhook** (`apps/server/src/http/billing-webhook.ts`, then `packages/api/src/features/billing/webhook.ts`)

7. Dodo posts a signed `subscription.active` event to `/api/webhooks/dodo`.
8. `handleDodoWebhook` reads the body as **raw text**. Parsing it first would change the bytes and break the signature.
9. `processDodoWebhook` asks the provider to check the signature (`verifyWebhook`, with `DODO_PAYMENTS_WEBHOOK_KEY`). A bad signature answers 401, and only the reason is logged.
10. `claimWebhookEvent` inserts the `webhook-id` into `webhook_event_log`. If it is already there, this delivery was handled before, and the answer is 200 with no changes.
11. `routeEvent` picks the handler by event type. For `subscription.active`, `handleSubscriptionActive`:
    - skips the event if the subscription is no longer active (events can arrive out of order)
    - finds the user: by Dodo customer ID, then subscription ID, then `metadata.userId`, then the email of an account with a pending checkout. If no user matches, it throws, so Dodo retries and the failure is visible
    - does not replace a different subscription the user is still paying for
    - picks the plan from the product ID (`resolvePlan`), sets the row to `active` with `current_period_end` from Dodo's next billing date, and resets the usage counters
12. If anything throws, the claim is released and the answer is 500, so Dodo's retry is processed (Dodo tries up to 8 times over about 27 hours).

**Using Pro**

13. On the next AI call, `aiProcedure` calls `entitlementService.hasPaidAccess`, which uses `getEffectiveAccess`: `active`, a paid plan, and a period end that has not passed (plus a 24-hour grace for late renewals) means paid.
14. Renewals, cancellations, failed payments and expiry arrive as other events (`subscription.renewed`, `.cancelled`, `.on_hold`, `.failed`, `.expired`) and update the same row. A cancelled plan stays paid until its period ends.

**Things to know**

- Test this locally with Dodo test-mode keys and a tunnel to your machine; [setup](../foundation/setup.md) lists the variables. Never point a local server at live keys.
- A chargeback (`dispute.opened`) is only logged at error level. It needs a person.

**Tests:** `packages/api/src/features/billing/webhook.test.ts` (signature, duplicates, out-of-order events, trial pass, `resolvePlan`), `apps/server/src/http/billing-webhook.test.ts` (the HTTP route), `router.checkout.test.ts`, `service.test.ts`.

## Based on

- [Zulip: life of a request](https://zulip.readthedocs.io/en/latest/tutorials/life-of-a-request.html) and [GitLab: architecture walkthroughs](https://docs.gitlab.com/ee/development/architecture.html): follow one request through every layer, naming the code
- [Standard Webhooks](https://www.standardwebhooks.com/): signature on the raw body, idempotency by webhook ID
- [OWASP API1:2023 Broken Object Level Authorization](https://owasp.org/API-Security/editions/2023/en/0xa1-broken-object-level-authorization/): owner check in every query
- The code named on this page
