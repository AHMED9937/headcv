# Deploy and roll back

**Type:** how-to (runbook) · **Owner:** founder · **Checked:** 2026-12-17 against the Vercel docs and Vercel CLI 59.5

## How a normal deploy works

Merging a pull request into `main` is the deploy ([how we work](../foundation/workflow.md#9-merge-which-is-the-deploy)). Vercel then:

1. builds the web app and the server function;
2. runs pending database migrations, as the last build step ([failed deploy or migration](./failed-deploy-or-migration.md) covers when this fails);
3. points `www.headcv.com` at the new deployment, but only if every step passed.

If the build fails, nothing changes for users: the last good deployment stays live.

## Symptoms

The site, sign-in, saving or payments broke soon after a merge. The latest deployment in Vercel → Deployments went live around the time the trouble started.

## Check (2 minutes)

1. Open `https://www.headcv.com/api/health`. A 503 names the part that is down.
2. In Vercel → Deployments, note the **Current** production deployment and the one before it.
3. Look for new errors: `vercel logs --environment production --level error --since 30m`.

If the trouble started with the deploy, **roll back first and find the cause after**. A rollback takes about a minute. Debugging while users are affected does not.

## Fix: roll back

**Dashboard:** open Deployments, pick the last good production deployment, open its menu (**⋯**) and choose **Instant Rollback**.

**CLI**, from a linked checkout:

```bash
vercel rollback <deployment-url-or-id>
vercel rollback status          # see if it finished
```

On the Hobby plan you can roll back only to the previous production deployment. On Pro, any deployment that was live before.

### What a rollback does not undo

- **Environment variables.** The old deployment runs with its old values, because they were fixed when it was built. If a changed variable caused the problem, fix it in Vercel and redeploy.
- **The database.** Migrations that ran stay. This is safe because migrations only add things ([ADR 0007](../decisions/0007-migrations-run-automatically-and-only-add.md)), so old code still works with the new schema. Data the bad version wrote also stays. If data was damaged, stop and go to [escalate](#escalate).
- **Other services.** Dodo, S3 files and emails already sent are not touched.

### After a rollback, merges no longer go live

Vercel turns off automatic production assignment after a rollback. Merges into `main` still build, but they do not go live until someone promotes a deployment. Forgetting this step is the most common mistake after a rollback.

## Fix the cause

1. Make a pull request that either reverts the bad merge or fixes it:

   ```bash
   git switch -c fix/<what-broke> origin/main
   git revert -m 1 <merge-commit>      # or write the fix
   ```

2. Follow the normal path: local CI, the pull request, checks green, merge ([how we work](../foundation/workflow.md)). If you can, test the fix on its preview deployment first.
3. When the new production deployment shows **Ready**, promote it. This puts it live and turns automatic assignment back on.
   - **Dashboard:** select the deployment, then **Promote**.
   - **CLI:** `vercel promote <deployment-url-or-id>`

## Verify

- `/api/health` answers 200 and `"healthy"`.
- The broken flow works on `www.headcv.com`. Use a test account, not a customer's.
- `vercel logs --environment production --level error --since 15m` shows no new errors of the same kind.
- Deployments shows the fixed deployment as **Current**, and the next merge goes live without help.

## Escalate

Tell the founder at once if:

- the rollback fails, or another rollback is still in progress (Vercel runs one at a time);
- payments or sign-in were affected (users may have paid without getting Pro, see [payments and Pro access](./payments-and-pro-access.md));
- data looks wrong. Neon's **instant restore** can return the database to an earlier point in time, within the plan's history window. Every write since that moment is lost, so only the founder decides to use it.

Tell them what users saw, when it started, which deployment you rolled back to, and what you tried.

## Based on

- [Vercel: Instant Rollback](https://vercel.com/docs/instant-rollback): environment variables are not rolled back; automatic assignment stays off until a deployment is promoted
- [Vercel: promoting a deployment](https://vercel.com/docs/deployments/promoting-a-deployment)
- [Neon: instant restore](https://neon.com/docs/introduction/branch-restore)
- [Google SRE book, introduction](https://sre.google/sre-book/introduction/): most outages come from changes, so make changes easy to undo
