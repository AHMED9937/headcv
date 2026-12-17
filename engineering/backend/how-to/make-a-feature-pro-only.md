# How to make a feature Pro-only

**Type:** how-to · **Owner:** founder · **Checked against:** the ATS Score gate (`ai.analyzeResume`) and resume deletion (`resumeService.delete`), 2026-12-17

Use this when free users must not get a feature, or get only a limited amount of it. The rule behind every step: **the server decides**. Hiding a button is a courtesy; the check on the server is the protection.

## 1. Pick the kind of gate

| The feature is… | Gate | Example |
|---|---|---|
| an AI call, Pro only | build the procedure on `aiProcedure` | `ai.rewriteField` |
| not AI, Pro only | in the handler, after the ownership check: `if (!(await entitlementService.hasPaidAccess(userId))) throw upgradeRequired(...)` | `ai.analyzeResume` (`assertAtsScoreAccess`) |
| free up to a limit | a limit in `PLAN_LIMITS` and an entitlement method that counts usage | one free resume (`getResumeAllowance`), one free import (`reserveImport`) |

All of these live in `packages/api/src/features/billing/` (`ai-procedure.ts`, `service.ts`). Never decide "paid" yourself from `plan` or `status`: call the entitlement service, which uses `getEffectiveAccess`.

## 2. Add an upgrade reason

The reason tells the web app which upgrade message to show.

1. Server: add it to `UpgradeReason` in `packages/api/src/features/billing/upgrade-required.ts`, and add its message as a constant in `billing/service.ts` (like `ATS_SCORE_PAID_MESSAGE`).
2. Throw it: `throw upgradeRequired("your-reason", YOUR_PAID_MESSAGE)`. This always sends status 403 with `data.reason`.
3. Web: add the reason to `upgradeReasonSchema` in `apps/web/src/dialogs/billing/schema.ts`.
4. Web: add its title and description to `apps/web/src/dialogs/billing/upgrade.tsx`, each with a **new** Lingui `id` (for example `billing.upgrade.yourReason.title`), then run `pnpm lingui:extract` and translate it in `apps/web/locales/ar-SA.po`.

Reusing an existing reason, such as `ai-pro`, needs only step 2.

## 3. Let the web app react

- A refused call opens the upgrade dialog by itself: the oRPC client sees `UPGRADE_REQUIRED` and calls `openUpgradeOnLimit` (`apps/web/src/libs/orpc/client.ts`).
- **Exception: calls made from inside an open entry editor.** Only one dialog can be open, so the upgrade dialog would close the editor and lose its text. Add the procedure's path to `UPGRADE_OFFERED_IN_PLACE` in `client.ts` and show the upgrade offer inside the editor instead, as the field AI buttons do.
- To show a Pro badge or upsell before the click, use `useSubscription()` (`isPaid`) from `apps/web/src/features/billing/use-subscription.ts`. That is display only; the server check stays.

## 4. Test it

Server, in the procedure's test (see [How to add an API procedure](./add-an-api-procedure.md#5-write-the-tests)):

| Case | Expect |
|---|---|
| Free user | `UPGRADE_REQUIRED`, `status: 403`, `data.reason` is your reason, and no AI or credit used |
| Paid user | it works |
| Free user, someone else's resume (gate in the handler) | `NOT_FOUND`, not `UPGRADE_REQUIRED`: ownership comes first. With `aiProcedure` the plan is checked first instead, which reveals nothing about the resume |

Web: if you added a reason, extend `apps/web/src/libs/orpc/upgrade-on-limit.test.ts` so the reason opens the dialog.

## 5. Check the selling side

If the feature is a reason to buy, tell the founder in the PR. The plan limits shown in pricing come from `billing.getPlans`, but the pricing page wording and the upgrade dialog copy are product decisions.

## Based on

- [OWASP API5:2023 Broken Function Level Authorization](https://owasp.org/API-Security/editions/2023/en/0xa5-broken-function-level-authorization/): every function checks the caller's rights on the server
- [OWASP API6:2023 Unrestricted Access to Sensitive Business Flows](https://owasp.org/API-Security/editions/2023/en/0xa6-unrestricted-access-to-sensitive-business-flows/): limits on flows that cost money
- `packages/api/src/features/billing/ai-procedure.ts`, `upgrade-required.ts` and `packages/api/src/features/ai/router.ts`: the gates described here
