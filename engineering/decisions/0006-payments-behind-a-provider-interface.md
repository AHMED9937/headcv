# ADR 0006: Take payments through Dodo Payments, behind a provider interface

- **Status:** accepted
- **Date:** 2026-09-25 (code); recorded here on 2026-12-12
- **Deciders:** founder

> Recorded after the fact from the billing slice spec (`Doc/pack/history/slices/01-billing-subscriptions-dodo.md`) and the code. **Why Dodo rather than another provider is only partly written down.** On 2026-12-17 the founder confirmed there is no written record of the reasons, so they stay inferred.

## Context and problem

HeadCV needed paid subscriptions for users worldwide, including Egypt. The v1 plan named "Stripe/PayPal" for later. The billing spec chose Dodo Payments for customers outside Egypt and planned a local provider, ePay, for Egypt later. Business logic (plans, limits, access) should not change when a provider is added or replaced.

## Decision drivers

- Accept payments from users worldwide
- Dodo acts as Merchant of Record, which also builds trust on the pricing page (from the spec)
- Add a second provider later without rewriting billing logic
- Not recorded: whether Stripe was ruled out because of where the business is based

## Options considered

1. Call one provider's SDK directly from billing code
2. A `PaymentProvider` interface, with Dodo as the first implementation and an ePay stub

## Decision

Chosen option: **2**, because plans and access live in HeadCV's own tables and services, and each provider only translates checkout, portal and webhooks.

## Consequences

- Good, because `PaymentProvider` (`packages/api/src/features/billing/provider.ts`) is the only place that knows a provider. `getEffectiveAccess` and the entitlement checks never do.
- Good, because webhooks are normalised by the provider (`verifyWebhook`) before billing code reads them.
- Bad, because ePay is an unfinished stub. `getPaymentProvider` sends every country to Dodo today, even though the spec planned ePay for Egypt.
- Bad, because the interface was shaped by one real provider. A second one may need it to change.
- A new provider must implement the whole interface, verify its own webhook signatures, and be reviewed before it can take money.

## More information

- `packages/api/src/features/billing/`: `provider.ts`, `dodo-provider.ts`, `epay-provider.ts`, `webhook.ts`, `service.ts`
- `apps/server/src/http/billing-webhook.ts`: the raw-body webhook route
- [Life of a request: a payment makes a user Pro](../backend/life-of-a-request.md#2-a-payment-makes-a-user-pro)
