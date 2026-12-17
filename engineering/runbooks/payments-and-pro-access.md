# Payments and Pro access

**Type:** how-to (runbook) · **Owner:** founder · **Checked:** 2026-12-17 against `packages/api/src/features/billing/`, `apps/server/src/http/billing-webhook.ts` and the Dodo docs

How payment turns into Pro is in [life of a request](../backend/life-of-a-request.md#2-a-payment-makes-a-user-pro). In short, two paths make a user Pro, and either one is enough:

- **The checkout return:** `/checkout/success` calls `billing.verifyAndActivate`, which asks Dodo whether the checkout was paid.
- **The webhook:** Dodo posts signed events to `/api/webhooks/dodo`.

## A user paid but is not Pro

**Check, in this order:**

1. **Ask the user to refresh their status.** Settings → Billing shows "Your payment is being processed" with a **Refresh Status** button while the row is `pending`. The button runs the same check as the checkout return. It solves most cases, for example a user who closed the tab before returning from Dodo.
2. **Read the webhook logs:**

   ```bash
   vercel logs --environment production --since 24h --query "billing-webhook" --expand
   ```

   | Log line | Meaning | Fix |
   | --- | --- | --- |
   | `rejected webhook … ` and status 401 | The signature check failed. | `DODO_PAYMENTS_WEBHOOK_KEY` in Vercel does not match the webhook's secret in the Dodo dashboard. Copy the secret again and redeploy. Dodo retries failed deliveries, so events from the last day still arrive. |
   | `cannot find user for subscription …` and status 500 | No account matched the payment. | See the next step. |
   | `ignored: user … pays via …` | The user already pays through another subscription. | Nothing is lost. Check in Dodo which subscription they want to keep. |
   | `… skipped: subscription … is now …` | The event arrived after the subscription changed again. | None. |

3. **No matching account.** The webhook looks for the user in this order:
   1. Dodo customer ID;
   2. subscription ID;
   3. `metadata.userId` from the checkout;
   4. the email of an account with a pending checkout.

   A user who paid with a different email and without checkout metadata (for example through a link sent by hand) matches none of them. Find their account and their Dodo customer, and escalate: linking them is a database change.

Dodo retries a failed delivery up to 8 times over about 27 hours, and it shows every attempt in its webhook log. Once the cause is fixed, the next retry activates the user.

## Log lines that always need a person

| Line | What to do |
| --- | --- |
| `DISPUTE OPENED dispute=… payment=…` | A chargeback. Answer it in the Dodo dashboard before its deadline. |
| `TRIAL PASS PAID TWICE` or `TRIAL PASS PAID BY SUBSCRIBER` | The user was charged for a pass they could not use. Refund that payment in Dodo. Their plan is already kept. |

## Verify

- The user's Settings → Billing shows the paid plan, and Pro features open without an upgrade dialog.
- Dodo's webhook log shows the latest delivery with a 2xx status.

## Escalate

Tell the founder about:

- any refund, dispute or manual database change;
- a webhook secret that must be rotated;
- several users affected at once, which usually means a config problem rather than one user.

Never share payment details or a customer's email in a pull request, an issue or a chat.

## Based on

- [Dodo Payments: webhooks](https://docs.dodopayments.com/developer-resources/webhooks): any non-2xx answer is retried, up to 8 attempts
- [OWASP API6: unrestricted access to sensitive business flows](https://owasp.org/API-Security/editions/2023/en/0xa6-unrestricted-access-to-sensitive-business-flows/)
- [Google SRE book: being on-call](https://sre.google/sre-book/being-on-call/)
