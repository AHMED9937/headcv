# Runbooks

**Type:** how-to · **Owner:** founder · **Checked:** 2026-12-17 · **Review:** after every incident, and twice a year

A runbook says what to do when something goes wrong in production, step by step, so nobody has to work it out under pressure. Writing the steps down ahead of time is what makes them fast: Google's SRE teams measured about three times faster recovery with a playbook than without.

Start with [production at a glance](./production.md): what runs where, and where to look.

## When something is wrong: the first five minutes

1. **Is it down?** Open `https://www.headcv.com/api/health`. It should answer `"status":"healthy"` with the database and storage both healthy. A 503, or an unhealthy part, tells you where to look.
2. **What changed?** Most outages follow a change. Check the latest production deploy in Vercel (Deployments) and the latest merges on `main`.
3. **If a deploy caused it, roll back first and debug later:** [deploy and roll back](./deploy-and-roll-back.md).
4. **Otherwise, find the symptom below** and follow its runbook.
5. **Write down what you did and when**, as you go. It becomes the incident note (see the end of this page).

## Symptom → runbook

| Symptom | Runbook |
|---|---|
| The site or API is broken after a merge | [Deploy and roll back](./deploy-and-roll-back.md) |
| A deploy failed, or a migration failed | [Failed deploy or migration](./failed-deploy-or-migration.md) |
| Preview deployments fail with "Resource provisioning failed" | [Failed deploy or migration](./failed-deploy-or-migration.md#preview-deployments-fail-resource-provisioning-failed) |
| AI features say "very busy", "could not reach" or fail | [AI not working](./ai-not-working.md) |
| A user paid but is not Pro, or webhooks fail | [Payments and Pro access](./payments-and-pro-access.md) |
| Sign-up emails do not arrive | Check `SMTP_*` in Vercel; search the logs for `There was an error sending mail.` or `Failed to send verification email`. |
| A user cannot sign up with email | Their email domain is not on the allowed list (the error names the allowed providers). Production uses the default list in `packages/env/src/server.ts`; setting `SIGNUP_ALLOWED_EMAIL_DOMAINS` in Vercel replaces it. The user can sign in with Google instead. |
| A user lands on `/auth/error` after Google sign-in | In Google Cloud, check the OAuth client lists `<APP_URL>/api/auth/callback/google` as a redirect address. Then check `APP_URL` and `GOOGLE_CLIENT_*` in Vercel. |

## Rules for runbooks

These follow the "five A's" that incident teams use:

- **Actionable:** every step is something to do or check, with the exact command, page or query. No background reading in the middle of an incident; link to it instead.
- **Accessible:** all runbooks are in this folder, linked from this page.
- **Accurate:** a step that has never been tried is marked "untested". Fix a wrong step the same day.
- **Authoritative:** one runbook per problem. Do not keep copies elsewhere.
- **Adaptable:** after every incident, update the runbook you used, or write the one you wished you had.

Write a new runbook with these sections: **Symptoms**, **Check**, **Fix**, **Verify**, **Escalate** (who, and what to tell them). Keep it to one screen if you can.

## After an incident

Write a short note in the PR or issue that fixes it: what users saw, when it started and ended, the cause, and what will stop it happening again. Blame the system, not people. Then update the runbook.

## Based on

- [Google SRE book, introduction](https://sre.google/sre-book/introduction/): playbooks give roughly a 3x improvement in time to recover; most outages come from changes
- [Google SRE book: being on-call](https://sre.google/sre-book/being-on-call/): clear escalation paths, defined procedures, blameless postmortems
- [Rootly: incident response runbooks](https://rootly.com/incident-response/runbooks): the five A's (actionable, accessible, accurate, authoritative, adaptable)
- [Google SRE book: postmortem culture](https://sre.google/sre-book/postmortem-culture/)
